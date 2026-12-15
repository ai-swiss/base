---
track: reference
audience: "équipes d'implémentation, relecture du standard"
role: guide
next: "specs/format.md, docs/fr/preuves.md"
---
# Guide de la suite de conformité

*English version: [docs/conformance.md](../conformance.md)*

Les deux suites de conformité de BASE 2.0 sont dans `suite/` (le format) et `suite-interface/` (l'interface). Elles font partie de la norme et sont publiées sous la licence Apache 2.0: un programme peut les jouer et les livrer avec ses propres tests.

## Contenu de `suite/`

| Fichier | Portée |
| --- | --- |
| `suite/MANIFEST` | Manifeste d'intégrité SHA-256 et comptes canoniques couvrant tous les fichiers de la suite (y compris `vectors.jsonl` décompressé). Les volumes exacts de l'édition courante figurent dans `suite/MANIFEST` et dans le [Registre de preuves](preuves.md). |
| `suite/vectors.jsonl.gz` | Vecteurs compressés en gzip: étapes normatives 1 à 4, codes d'erreur et avis du registre `suite/codes.tsv`, faits canoniques et génération des cartes (décompressable via `npm run suite:unpack`). |
| `suite/tools.jsonl` | Cas de validation des types d'entrée d'outils (`fits()`) et de normalisation de cellules (`cellForm()`). |
| `suite/nostate.jsonl` | Cartes de refus des chemins d'état invalides (`noState()`: segments à point, chemins non UTF-8, chemins en double ou mal formés). |
| `suite/notvectors.jsonl` | Lignes négatives mal formées selon [format, section 3.10 «Conformance»](../../specs/format.md#310-conformance) (valide les lecteurs stricts des lignes de la suite). |
| `suite/annex-a.abnf`, `suite/casefold.txt`, `suite/ccc.txt`, `suite/chars.txt`, `suite/compose.txt`, `suite/decomp.txt`, `suite/ignorable.txt`, `suite/codes.tsv`, `suite/names.tsv` | Grammaire ABNF normative, tables Unicode du lecteur (casse, classes de caractères, normalisation, points de code ignorables par défaut; leurs versions dans `suite/MANIFEST`), registre des codes de constat et table de remplacement des noms non UTF-8. |

## Exécuter la suite de conformité

```bash
npm run test:conformance
```

Cette commande exécute `test/run-conformance.mjs`, qui:

1. Décompresse `suite/vectors.jsonl.gz` en mémoire (ou lit `suite/vectors.jsonl` s'il est présent) et vérifie chaque fichier contre sa taille exacte et son empreinte SHA-256 dans `suite/MANIFEST` (échec immédiat sur toute dérive ou altération). `suite/MANIFEST` est lu strictement: sa ligne de nom, ses lignes de fichiers, les versions de ses tables et ses comptes; une ligne d'une autre forme fait échouer l'exécution.
2. Lit chaque ligne de `suite/vectors.jsonl` d'abord par le lecteur strict des lignes de la suite; une ligne qu'il refuse, ou un id donné deux fois, fait échouer l'exécution. Exécute ensuite chaque vecteur de `suite/vectors.jsonl` sur `read()` (`src/core/m/`) en exigeant des faits canoniques identiques octet pour octet. Chaque carte d'un vecteur de cartes est comparée à l'unique fonction de carte du lecteur, celle qu'emploient `change` et `check`.
3. Compare les comptes de `suite/MANIFEST` aux comptes des fichiers.
4. Exécute chaque vecteur de `suite/nostate.jsonl` sur `noState()` dans `src/core/m/program.mjs`, après vérification de sa forme (membres `id`, `files`, `other`, `dots`, `path`, listes dans l'ordre des points de code).
5. Exécute chaque vecteur de `suite/tools.jsonl` sur `fits()` et `cellForm()` dans `src/core/m/tool.mjs`; un vecteur qui donne la valeur complète d'une ligne `Input:` est d'abord coupé par `cutInput()`. Une ligne qui n'a ni la forme d'un cas de valeur (`fits`) ni celle d'un cas de cellule (`output`) fait échouer l'exécution.
6. Vérifie chaque cas de remplacement de nom d'entrée non UTF-8 de `suite/names.tsv` sur `decodeEntryName()` (`src/core/text.mjs`), puis passe chaque ligne négative mal formée de `suite/notvectors.jsonl` au lecteur strict des lignes de la suite (clés JSON en double, seizets d'indirection UTF-16 isolés (surrogates), listes non triées par octet, segments à point) et échoue si une ligne est acceptée.
7. Compare les comptes de l'exécution à la déclaration `claim` que `base version` imprime pour le programme construit à côté (`dist/base.mjs`), et échoue si un compte diffère.

Pour extraire `suite/vectors.jsonl` sur disque pour une implémentation externe:

```bash
npm run suite:unpack
```

## Faire tourner la suite sur un autre lecteur

`test/run-conformance.mjs` appelle le lecteur de ce dépôt. Pour faire tourner la suite sur un autre lecteur, faites ce qu'il fait avec ce lecteur à sa place:

```text
pour chaque ligne de suite/MANIFEST: le fichier qu'elle nomme a cette taille et ce SHA-256
pour chaque vecteur v de vectors.jsonl (un objet JSON par ligne):
    fichiers = v.files, chaque valeur décodée du base64
    faits = votre lecteur sur (fichiers, v.other, v.dots), écrit comme le texte de faits du format 3.7 (The facts)
    conformité des faits: faits == v.facts, octet pour octet
    conformité de la livraison: la ligne state et, pour un vecteur valide, les lignes delivered et replaced égalent celles de v.facts
    si v a des pages: vos pages de cet état ont exactement les chemins de v.pages, chacune avec ses octets décodés
pour chaque ligne n de nostate.jsonl: votre lecteur refuse l'entrée (n.files, n.other, n.dots) et nomme n.path
si votre programme exécute des outils: pour chaque ligne t de tools.jsonl, votre ajustement de t.value vaut t.fits, ou votre forme de cellule de t.output vaut t.result
si votre programme lit lui-même les lignes de la suite: il refuse chaque ligne de notvectors.jsonl
comptez ce qui a passé, et écrivez la déclaration du format 3.10 (Conformance) avec ces comptes
```

## Contenu et exécution de `suite-interface/`

`suite/` vérifie comment un lecteur transforme les octets d'un dossier en faits; `suite-interface/` vérifie ce que les opérations du programme répondent, écrivent et refusent, telles que [specs/program.md](../../specs/program.md) les énonce.

```bash
node test/run-interface.mjs
```

- **Des vecteurs liés aux clauses:** chaque vecteur nomme la clause du texte du programme qu'il teste, chaque clause de la partie interface est nommée par un vecteur, et `suite-interface/MANIFEST` porte l'empreinte et la taille de chaque fichier de vecteurs et de chaque registre.
- **Une famille doit attraper un défaut:** chaque famille de vecteurs est aussi jouée sur une copie du programme de référence qui porte un défaut semé, et la passe échoue si les vecteurs que ce défaut doit faire tomber y passent.
- **Le même résultat par les deux portes:** la suite peut jouer chaque vecteur qui a un équivalent serveur comme un appel au serveur MCP, jugé par le même résultat attendu, et peut tourner sur un autre programme; l'en-tête de `test/run-interface.mjs` donne les options.

## Se déclarer conforme

Un programme qui lit des dossiers BASE déclare sa conformité à une édition nommée du standard. Cette publication est l'édition `2.0`: le texte (section 3 et annexe A de [specs/format.md](../../specs/format.md)) et la suite de `suite/`. Une édition publiée ne change plus: un vecteur ou un texte corrigé vient dans une nouvelle édition, sous un nouveau nom (`2.0.1` après `2.0`). Les règles sont dans [format, section 3.10 «Conformance»](../../specs/format.md#310-conformance); en bref:

| Déclaration | Ce que le programme écrit, pour chaque vecteur de l'édition |
| --- | --- |
| **Livraison** (`delivery`) | la même ligne `state`, étape comprise, et pour un vecteur valide les mêmes lignes `delivered` et `replaced`. Pour un harnais, un serveur ou un assistant qui doit savoir si un dossier est utilisable et quelles règles vont avec quelle façon de travailler. |
| **Faits** (`facts`) | les mêmes octets que le `facts` du vecteur. La conformité des faits comprend celle de la livraison. Pour tout ce dont la sortie est comparée ou signée: différences entre deux états, épinglages, relevés, chaîne d'intégration. |
| **Cartes** (`pages`) | les chemins et les octets exacts de `pages` sur chaque vecteur de cartes. Se déclare à côté d'une des deux classes, jamais seule. |

Une déclaration est une phrase qui nomme la classe, l'édition, la source des états (la mémoire, une révision git, un disque), les comptes passés et la version d'Unicode selon laquelle il lit (celle des tables de la suite, que nomme tout texte de faits; `base version` imprime sous `unicode` celle de son environnement, qui peut être plus récente), sous la forme `«Reads BASE 2.0: facts conformance with pages, edition 2.0, from a git revision and from memory, <v> of <v> vectors, <p> of <p> page vectors, <m> of <m> maps that are no state refused, <s> of <s> size vectors done, Unicode through 17.0.0, texts up to <n> bytes.»` Un programme qui lit un disque dont le système de fichiers replie la casse ou normalise les noms ajoute `«from a disk that changes names»`. «Compatible avec BASE», «prend en charge BASE 2.0» ou «conforme» sans la classe ni l'édition ne sont pas des déclarations, et un programme ne déclare qu'une édition dont il a exécuté tous les vecteurs. Le mot `issue` de ces phrases désigne l'édition du standard. Un vecteur de taille (*size vector*) est un vecteur de `suite/vectors.jsonl` dont l'identifiant commence par `s10:size-` ou `s11:size-` ([format, section 3.2, F6](../../specs/format.md#32-stages-units-and-the-reach-of-a-fault)); `<s>` est leur nombre dans ce fichier.

La phrase entre guillemets ci-dessus est la déclaration normative qu'une implémentation inscrit dans sa documentation ([format, section 3.10 «Conformance»](../../specs/format.md#310-conformance)). Le programme de référence affiche également un résumé condensé sur la ligne `claim:` de `base version` (qui y joint le compte de `tools.jsonl`):

```text
claim: Reads BASE 2.0: facts conformance with pages, edition 2.0-draft.1, from memory, 15047 of 15047 vectors, 2717 of 2717 page vectors, 100 of 100 maps that are no state refused, 28 of 28 size vectors done, 111 of 111 cases of a tool, Unicode through 17.0.0, texts up to 536,870,888 bytes.
```

Le programme de référence lit une révision git par le même lecteur, et sa déclaration ne nomme que la mémoire: la suite passe en mémoire, et la lecture d'une révision est testée sur quelques états comparés au disque. La suite de conformité (`npm run test:conformance`) et le différentiel du format passent sur macOS, Linux et Windows. Sur chaque plateforme que `data/platforms.tsv` marque comme mesurée, une installation de l'archive sur machine vierge donne aussi les témoins qu'affiche le [démarrage rapide](demarrage-rapide.md); ce qui n'est pas mesuré sur une plateforme est dit dans le même fichier et dans [Limites](limites.md).

**Quand un vecteur et le texte divergent.** Le texte fait foi. Si la clause que nomme un vecteur tranche l'état autrement, le vecteur est un défaut: un programme peut s'en écarter en nommant le vecteur et la clause à côté de sa déclaration, et l'édition suivante corrige le vecteur. Si la clause ne tranche pas, le vecteur vaut pour toute déclaration envers l'édition, et l'édition suivante écrit la phrase. Dans les deux cas, signalez le défaut dans le suivi des tickets du projet.

## Qui peut se dire conforme

Une déclaration de conformité est un énoncé de fait que chacun peut rejouer, et la personne ou l'organisation qui l'écrit en répond.

- **Seul compte un passage entier, sur des fichiers non modifiés.** Un programme peut être dit conforme à BASE 2.0 seulement s'il passe chaque vecteur que sa déclaration couvre, dans les suites qu'AI Swiss a publiées pour l'édition qu'il nomme. La suite d'une édition est l'ensemble des fichiers dont son `MANIFEST` donne les tailles et les empreintes: un passage sur un fichier qui en diffère, ou sur une partie des vecteurs, ne fonde aucune déclaration.
- **La déclaration est la phrase de la norme.** Elle nomme la classe, l'édition, d'où le programme prend ses états et les comptes passés ([format, section 3.10, Conformance](../../specs/format.md#310-conformance)). «Conforme» sans la classe ni l'édition, «compatible avec BASE» et «prend en charge BASE 2.0» ne sont pas des déclarations de conformité.
- **Personne ne certifie.** AI Swiss ne certifie aucun programme et ne tient aucun registre des déclarations. «Certifié», «officiel» et «approuvé par AI Swiss» ne sont disponibles pour personne ([TRADEMARKS.fr.md](../../TRADEMARKS.fr.md)). Une déclaration contestée se discute dans le suivi des tickets du projet, avec le vecteur et la sortie; AI Swiss peut dire publiquement qu'une déclaration n'est pas vérifiée ou qu'elle est fausse.
- **Un seul programme passe aujourd'hui.** Le programme de référence de ce dépôt, que publie AI Swiss, passe les suites de cette édition; sa déclaration est la ligne `claim:` qu'imprime `base version`. Aucun programme écrit de façon indépendante n'a passé les deux suites en entier. Les lecteurs écrits à l'aveugle que les vecteurs consignent ne lisent que le format, et ont été écrits par des modèles de langage à partir du texte rédigé par l'équipe du standard ([format, section 3.10, What conformance does not show](../../specs/format.md#310-conformance)). La forme texte n'est pas demandée à un second programme; un programme qui en imprime une emploie les mots fixes anglais.
- **Vous pouvez jouer, embarquer et livrer les suites.** Elles sont sous la licence Apache 2.0 ([LICENSING.fr.md](../../LICENSING.fr.md#la-norme)). Une suite modifiée n'est pas la suite d'une édition et ne se présente pas comme telle.
- **Seule AI Swiss publie une édition.** Le texte de la norme est sous CC BY 4.0: vous pouvez le copier, le traduire et l'adapter. Un texte modifié n'est pas une édition de BASE, prend un autre nom, et ne fonde aucune déclaration de conformité à BASE 2.0 ([GOVERNANCE.fr.md](../../GOVERNANCE.fr.md#le-standard-et-son-édition)).

## Admettre un nouveau vecteur

Un nouveau vecteur de conformité n'est admis que si:

1. Il cite la clause normative exacte de [specs/format.md](../../specs/format.md) ou [specs/program.md](../../specs/program.md) qui tranche son état.
2. Il passe de façon déterministe, sans dépendance à l'horloge (dates passées explicitement par `on`), à la locale ou à l'ordre du système de fichiers.
3. `suite/MANIFEST` est mis à jour et `npm run check:all` sort `0`.

Chaque vecteur note aussi quels lecteurs écrits indépendamment, à partir du seul texte, ont produit sa sortie attendue à leur premier essai: le membre `blind` pour les faits, `blind_delivery` pour la livraison, et `pages_blind` pour les cartes d'un vecteur de cartes. Un vecteur dont la liste est vide est provisoire pour cette sortie: il engage une déclaration comme tout autre, et c'est la première chose que vérifie une nouvelle implémentation indépendante (voir le [Registre de preuves](preuves.md) pour les comptes exacts de cette édition).

## Quand les octets d'une carte changent

Les cartes des vecteurs de cartes se réécrivent depuis le dépôt, jamais à la main:

```bash
node scripts/suite/generate.mjs        # réécrit suite/, cartes comprises, et suite/MANIFEST
node scripts/extract-data.mjs          # copie suite/MANIFEST dans data/MANIFEST
npm run build
npm run check:all
```

Le script refuse, sans rien écrire, quand les deux générateurs diffèrent sur un vecteur, quand les faits d'un vecteur ne sont pas ceux que donne `read()`, ou quand il ajouterait ou retirerait une carte. Il ne change que les `pages` d'un vecteur dont les cartes diffèrent, et il vide le `pages_blind` de ce vecteur, puisqu'aucun générateur indépendant n'a écrit les nouveaux octets: le vecteur devient provisoire pour ses cartes ([format, section 3.10 «Conformance»](../../specs/format.md#310-conformance)). Tout autre octet de `vectors.jsonl` est gardé.

Le dépôt ne contient aucun générateur indépendant: le script ne peut que retirer des noms de `pages_blind`, et aucun contrôle ne peut dire si un nom ajouté à la main est mérité. La prose de la [section 3.9 du format, «Views»](../../specs/format.md#39-views) est tenue aux octets par les vecteurs: une modification de cette prose demande une relecture contre les vecteurs de cartes, puisque `check:all` ne lit pas la prose.
