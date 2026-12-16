# Développer BASE

*English version: [DEVELOPING.md](DEVELOPING.md)*

## Prérequis

- Node.js 22.0.0 ou plus récent pour lancer le programme (zéro dépendance npm à l'exécution). `npm run test:docs` demande Node.js 22.15 ou plus récent.
- Git (pour les lectures d'état `rev:<révision>` et la provenance d'historique).
- Python 3 (requis par `npm run test:core`: `test/test-contrib.mjs` vérifie que le jumeau Python de `contrib/find-bm25f.mjs` classe exactement comme la version JavaScript, selon le classement entier de la spécification, annexe D).
- Pour la porte (`npm run check:all`), Linux ou macOS, le réseau, et les outils que la CI installe dans ses propres étapes: les outils des règles que liste `node scripts/check-rules.mjs --print-install` (dont `reuse`, que `npm run test:docs` demande aussi), et `osv-scanner` 2.7.0, que le job `rules` de `.github/workflows/ci.yml` installe avec `go install`.
- Pour la suite navigateur (`npm run test:e2e`), deux outils de test et un navigateur, dont aucun n'entre dans le paquet publié:

  ```bash
  npm ci                                                 # playwright-core et axe-core, aux versions de package-lock.json
  npx playwright-core install chromium-headless-shell    # le Chromium sans interface que pilote playwright-core
  ```

  `BASE_E2E_NODE_MODULES` nomme un autre dossier `node_modules` et `BASE_E2E_CHROMIUM` un autre exécutable de navigateur. Si l'environnement fixe `PLAYWRIGHT_BROWSERS_PATH` vers un dossier de cache vide, retirez cette variable ou pointez-la vers le dossier où `playwright-core` a installé le navigateur (par exemple `$HOME/Library/Caches/ms-playwright` sous macOS). Quand une pièce manque, la suite s'arrête avec le code `2` et la commande à lancer. Un bac à sable qui interdit de démarrer un navigateur l'arrête de la même façon.

## Commandes courantes

```bash
npm run build            # Compile data/studio.html, complète data/guide.edits, assemble dist/base.mjs, dist/base-from-1.mjs et dist/SHA256SUMS
npm run build:catalogs   # Réécrit le portail docs/mechanisms.html, docs/simulations.html, les deux catalogues en Markdown et les deux pages de référence CLI
npm run check:build      # N'écrit rien: nomme chaque fichier construit de data/ et de docs/ qui n'est pas la construction de ses sources
npm run build:repro      # Construit deux fois et vérifie que les deux constructions donnent les mêmes octets
npm test                 # npm run test:core, puis npm run test:e2e
npm run test:core        # Cœur, surfaces, convertisseur, Contrib, scripts de construction, jetons, actifs du guide, unités de Studio, sondes, parcours (sans navigateur)
npm run test:e2e         # Studio et les autres pages dans Chromium sans interface: parcours, balayage des écrans, axe
npm run sim -- --tier 0  # Banc de simulations de profils (palier 0 déterministe)
npm run test:conformance # Suite de conformité normative (suite/MANIFEST et tous les fichiers de vecteurs)
npm run test:docs        # Liens, ancres, paires EN/FR, fr-synced, typographie, comptes du registre de preuves, REUSE, paquet, exemples, extraits en direct
npm run test:studio      # Tests unitaires de Studio seulement
npm run test:contrib     # Modules de contrib/ seulement (Python 3 requis)
npm run test:surfaces    # Indications, refus, messages
npm run test:from-1      # Convertisseur des dossiers 1.5.3
npm run test:tokens      # Jetons visuels seulement
npm run test:build       # Scripts de construction seulement
npm run test:probes      # Sondes adversariales seulement
npm run test:simulations # Parcours bout en bout seulement
npm run sim:list         # Liste les simulations de profils
npm run checks -- --holds B1.M16  # Lance les contrôles qui tiennent un énoncé
npm run checks -- --kind conversation  # Les contrôles qui attendent un modèle en direct (en attente, jamais lancés)
npm run checks -- --requires network,privileged --readings  # Ce que joue la veille hebdomadaire; ajoute ses relevés à data/readings.tsv
npm run check:all        # Le contrôle complet, dans l'ordre ci-dessous
```

La veille hebdomadaire (`.github/workflows/watch.yml`) joue les contrôles qui demandent un réseau ou une machine privilégiée, dont la matrice des versions de git (`test/git-matrix.mjs`, qui demande docker); `scripts/real-hosts.mjs` demande les CLI des hôtes et leur connexion, il se lance donc à la main et ses relevés s'ajoutent à la main à `data/readings.tsv`.

## Une commande avant de pousser

```bash
npm run check:all                         # node scripts/gate.mjs: chaque étape, puis le reçu de l'arbre
node scripts/gate.mjs --fast              # les étapes sans limite de temps propre, sur tout arbre; aucun reçu
node scripts/gate.mjs --list              # chaque étape, jouée ou laissée, avec sa raison
node scripts/gate.mjs --receipt <commit>  # le reçu de l'arbre d'un commit, ou pourquoi il n'en a pas
node scripts/gate.mjs --fails-before <réf> <test>...  # chaque étape, puis la preuve que chaque test échoue avant son correctif
```

La porte est `scripts/gate.mjs`. Elle lit ses étapes dans `.github/workflows/ci.yml`: les étapes des jobs `verify` et `rules` qu'un envoi sur `main` lance, dans leur ordre, de sorte que la porte et la CI sont une seule liste. Elle laisse les actions de la machine de CI, les étapes qui installent ses outils (ici, les [prérequis](#prérequis)), les étapes des seules demandes de fusion, et les jobs `windows` et `dco`; `--list` donne la raison de chacune. Elle joue chaque étape comme la machine Ubuntu ou macOS de la CI, avec bash, `CI=true` et un dossier personnel privé, et s'arrête à la première qui échoue.

Sur un arbre de travail propre, une fois chaque étape réussie, la porte écrit un reçu nommé par l'arbre du commit (`git write-tree`) dans le dossier git: `base-gate/<arbre>.json` sous `git rev-parse --git-common-dir`. Un arbre sale est refusé avant toute étape, et un arbre qu'une étape a changé n'a pas de reçu. **Aucun commit n'est candidat sans le reçu de son arbre:** `node scripts/gate.mjs --receipt <commit>` l'affiche, ou dit pourquoi aucun ne tient.

Un commit qui corrige un défaut nomme les tests qui prouvent le correctif: `node scripts/gate.mjs --fails-before <réf> <test>...` joue chaque étape, puis `scripts/fails-before.mjs`, qui joue chaque test nommé sur cet arbre et contre `src/`, `ui/`, `contrib/` et `dist/` de `<réf>`, le commit d'avant le correctif. Chaque test doit réussir ici et échouer là, et chaque cas qu'il ajoute doit afficher sa ligne PASS ici et aucune là; sinon il n'y a pas de reçu. Le reçu garde la preuve sous `fails_before`, et `--receipt` la nomme.

Les étapes, dans cet ordre:

| Étape | Commande | Ce qui est vérifié |
| --- | --- | --- |
| 1. Accord de la spécification et des données | `node scripts/extract-data.mjs --check` | N'écrit rien; nomme chaque fichier de `data/` qui diffère de `specs/program.md` ou de `suite/`, et s'arrête avec le code `1`. |
| 2. Fichiers construits | `npm run check:build` | N'écrit rien. `node ui/studio/build.mjs --check` compare `data/studio.html` et les quatre tables de messages de `data/` avec la construction de `ui/studio/`; `node scripts/build-catalogs.mjs --check` compare `docs/mechanisms.md`, `docs/mechanisms.html`, `docs/simulations.md`, `docs/simulations.html`, `docs/cli-reference.md` et `docs/fr/reference-cli.md` avec la construction de leurs sources. Chaque fichier qui diffère est nommé. La CI lance cette étape. |
| 3. Construction reproductible | `npm run build:repro -- --check-committed` | Deux constructions consécutives de `data/studio.html`, `data/guide.edits`, `dist/base.mjs`, `dist/base-from-1.mjs`, `dist/SHA256SUMS` et des pages de l'étape 2 donnent exactement les mêmes octets, ceux des fichiers enregistrés dans Git. |
| 4. Tests | `npm run test:core` | Les 13 opérations, MCP stdio et Studio HTTP, la suite des surfaces, la suite du convertisseur, les tests Contrib de parité JS/Python, les scripts de construction, les jetons visuels, les actifs du guide, les tests unitaires de Studio (dont le registre des `data-el` de `ui/studio/test/elements.tsv` comparé à la source), les sondes, les simulations de parcours, les tests de propriétés et les contrôles juridiques: les quatre lignes ci-dessous (volumes exacts dans [docs/fr/preuves.md](docs/fr/preuves.md)). |
| | `npm run test:probes` | Sondes adversariales et d'invariants couvrant les refus `R01` à `R07`, le treillis `Effect:` en 11 points, le confinement des chemins, des liens symboliques et de `Ignore:`, la vérification de l'empreinte des blobs du magasin d'exécutions, le blocage `Link` inter-origine, la revérification sous verrou (TOCTOU), les tableaux cités par une règle à un saut, le classement de `find` en direct et la sécurité HTTP. |
| | `npm run test:simulations` | Parcours bout en bout en MCP stdio, MCP HTTP, CLI seule, adoption de documents existants, propositions et fiches de décision, plusieurs dossiers avec `serve --folders`, paquets, évaluation par le banc (`scripts/bench.mjs --play`), verrouillage pour les personnes qui utilisent le dossier, registre de travail `prog.mjs` et synchronisation de tickets. |
| | `npm run test:properties` | Tests de propriétés à graines fixes: le lecteur et les lecteurs du magasin d'à côté sont totaux, le témoin est injectif et ne dépend pas de l'ordre, une modification ne change que sa place, le moteur de recherche ordonne totalement; puis `test/property-reader.mjs` lit 20 000 dossiers tirés de graines avec le lecteur de `src/core/m/`. |
| | `npm run check:legal` | N'écrit rien. `scripts/check-legal.mjs` compare les textes de licence de `LICENSES/` aux textes publiés, les licences de la norme et des deux suites à `LICENSING.md`, vérifie qu'un même contenu porte une seule licence et que `NOTICE`, `LICENSING`, `TRADEMARKS`, `GOVERNANCE` et `CONTRIBUTING` disent les points qu'ils doivent dire. |
| 5. Navigateur | `npm run test:e2e` | Studio dans Chromium sans interface: les parcours de `test/e2e/journeys/`, puis chaque état de `test/e2e/states.mjs` (Studio, le portail, les deux fiches du guide, le panneau du Compagnon) à chaque largeur, thème et langue de sa matrice, certains avec une commande qui a le focus du clavier ou le texte à 200 %, avec axe-core et les invariants de `test/e2e/lib/invariants.mjs` après chaque étape. Le portail, les deux fiches et le panneau ont aussi leurs propres parcours. `-- --capture <dossier>` garde une capture de chaque écran des états et écrit `index.json` à côté, chaque capture avec son état et ses axes (schéma `test/e2e/captures.schema.json`). |
| 6. Simulations de profils | `npm run sim -- --tier 0` | Scénarios canoniques répartis par profils types (`simulations/catalog.json`). Avec `--out <dossier>`, chaque parcours de protocole écrit dans le banc écrit une entrée `base.run-store.v1`; les parcours `W*` n'en écrivent pas. |
| 7. Conformité | `npm run test:conformance` | Intégrité et comptes de `suite/MANIFEST`, tous les vecteurs de format (chaque vecteur de page étant soumis à l'unique fonction de carte du lecteur, `src/core/m/`), d'outils, d'états invalides, de noms non UTF-8 et de lignes mal formées de `suite/`. |
| 8. Documentation | `npm run test:docs` | Exemples exécutables, liens internes, ancres, paires EN/FR, `fr-synced`, typographie, comptes du registre de preuves, couverture REUSE, liste du paquet npm et extraits de documentation lancés en direct. |
| 9. Règles | `npm run check:rules` | Les règles du code tiennent leurs plafonds (`rules/ceilings.json`), avec les outils de `rules/tools.json`; un outil absent arrête le contrôle avec le code `2` et sa commande d'installation. |
| 10. Vulnérabilités connues (npm) | `npm audit --audit-level=low` | Aucun avis du registre npm, à aucun niveau, pour un paquet de `package-lock.json`. Demande le réseau. |
| 11. Vulnérabilités connues (OSV) | `osv-scanner scan source --lockfile package-lock.json` | Aucune vulnérabilité connue de la base OSV pour `package-lock.json`. Demande `osv-scanner` et le réseau. |

## Sources et fichiers générés

Modifiez la source et lancez la commande qui écrit le fichier généré; ne modifiez jamais un fichier généré à la main. Une ligne dont la source est le fichier lui-même nomme un fichier écrit à la main que lisent les fichiers générés.

| Fichier généré | Source | Commande |
| --- | --- | --- |
| `data/studio.html`, `data/messages-studio.*.tsv` | `ui/studio/`, `ui/tokens/` | `npm run build` |
| `data/guide.edits`: une ligne par page du guide, puis une par actif de la version | `assets/guide/pages/` (un fichier par page, dans l'ordre de `GUIDE_PAGE_PATHS` de `scripts/guide-change.mjs`), et les trois fichiers livrés de ce dossier | `npm run build` |
| Le bloc de jetons entre ses deux marqueurs dans `assets/guide/pages/start/propose-adoption/proposition.html`, `assets/guide/pages/work/create-a-decision-sheet/render-decision-sheet.mjs` et `contrib/studio-cothinker/panel.html` | `ui/tokens/` | `node ui/tokens/build-tokens.mjs --write <fichier>` |
| `dist/base.mjs`, `dist/base-from-1.mjs`, `dist/SHA256SUMS` | `src/`, `data/` | `npm run build` |
| L'annexe C de `specs/program.md` (C.2 à C.5, C.7 à C.9 et les empreintes de C.1) | `data/operations.tsv`, `data/refusals.tsv`, `data/messages-en.tsv`, `data/help.en.txt` et les tables des noyaux | `node scripts/extract-data.mjs --from-data`; `--check` vérifie aussi les registres et leurs règles, la table française contre l'anglaise, et les lignes en vigueur de `data/operations.tsv` et `data/options.tsv` contre `src/ops/table.mjs` |
| `data/kinds.tsv`, `data/lines.tsv`, `data/next.tsv`, `data/operations.tsv`, `data/options.tsv`, `data/refusals.tsv`, `data/sfold.tsv`, et `suite-interface/MANIFEST` | `suite-interface/` | `node scripts/extract-data.mjs` |
| `data/MANIFEST`, `data/codes.tsv` et les tables du lecteur (`data/casefold.txt`, `data/chars.txt` et les autres que nomme `SUITE_COPIES` dans `scripts/extract-data.mjs`) | `suite/` | `node scripts/extract-data.mjs` |
| Annexe B, 8.2 et 8.3 de `specs/program.md` | `assets/guide/pages/`, `data/kernel.*.en.md`, `data/kernels.tsv` | `npm run build`, puis `node scripts/extract-data.mjs --from-data` |
| La colonne `level` de `data/statements.tsv` | les autres colonnes de `data/statements.tsv`, écrites à la main, et `data/checks.json`, qui dit quels contrôles tiennent chaque énoncé | `npm run build` (par `scripts/build-checks.mjs`); `npm run check:build` la vérifie |
| `test/checks/case-data.json`: les données que lit un cas de `test/needs.mjs` | lui-même, écrit à la main | aucune |
| `simulations/conversations.json`: les contrôles qui demandent un modèle en direct, rapportés en attente | lui-même, écrit à la main | aucune |
| `data/readings.tsv`, une lecture par ligne, liée à une empreinte; complété, jamais réécrit | les exécutions de `test/bench/replay-find.mjs --log` et de `test/checks.mjs --readings` | ces deux exécutants y ajoutent leurs lignes |
| La colonne `verdict` de `data/kernels.tsv`, les colonnes `status` et `evidence` de `data/platforms.tsv` | `data/readings.tsv` | `node scripts/build-readings.mjs`; `npm run check:build` les vérifie avec `--check` |
| `data/checks.json` | `test/checks/`, et les suites, parcours et simulations qui déclarent des contrôles | `npm run build` |
| Le tableau des fichiers de harnais de `START-HERE.md` et `START-HERE.fr.md` | `suite-interface/harness-files.tsv` (les fichiers), `data/harnesses.tsv` (le texte que propose `connect`) | `npm run build:catalogs` (`node scripts/harness-table.mjs`); `npm run check:build` le vérifie |
| Les vecteurs de `suite/`, cartes comprises | `test/oracle/draft-1/`, `src/core/m/` | `node scripts/suite/generate.mjs` |
| `docs/mechanisms.md`, `docs/mechanisms.html`, `docs/simulations.md`, `docs/simulations.html`, `docs/cli-reference.md`, `docs/fr/reference-cli.md` | `docs/mechanisms.json`, `docs/mechanisms.fr.json`, `simulations/catalog.json`, `simulations/catalog.fr.json`, `scripts/portal-client.js`, `scripts/portal.css`, `scripts/portal-strings.json`, `ui/tokens/`, `ui/studio/src/markdown.js`, `docs/public/assets/logo-ai-swiss-80.png`, `docs/public/assets/logo-ai-swiss-white-80.png`, `docs/*.md`, `docs/fr/*.md`, `base help` | `npm run build:catalogs` |

## Discipline de travail

1. **Les fichiers décrivent l'état actuel; le journal des versions (`CHANGELOG.fr.md`, `CHANGELOG.md`) porte l'historique.** La documentation et le code restent intemporels. Les pages publiques ne comparent pas avec les versions passées.
2. **Les nombres se mesurent.** Chaque chiffre cité dans `docs/fr/preuves.md` (`docs/evidence.md`) ou dans une page publique vient d'une exécution reproductible, avec son dénominateur exact, et chaque affirmation publique est accompagnée de sa limite.
3. **Les spécifications et le code avancent ensemble.** Un changement de `src/`, `data/` ou `ui/` qui change ce que le programme imprime change `specs/` dans la même contribution.
4. **Ne jamais committer de secrets, de notes de travail privées ou d'artefacts `.temp/`.**
5. **Les noyaux ont un budget de mots.** `scripts/extract-data.mjs` tient un plafond pour chaque `data/kernel.<variante>.en.md` (`KERNEL_WORDS_MAX`) et refuse, en le nommant, un noyau qui le dépasse ou une variante sans plafond, dans `--check` et `--from-data`, donc dans `npm run check:all`. Un mot ajouté à un noyau se paie par un mot retiré du même noyau. Une correction passe d'abord par une page du guide, l'aide, un message ou un contrôle; un plafond ne se relève que dans ce fichier, exprès, avec la conversation qui prouve que les mots sont nécessaires.
6. **Un commentaire énonce un invariant ou une raison.** Il dit ce qui doit rester vrai ou pourquoi le code est ainsi, en mots qui se suffisent. Il ne raconte aucun historique (ce qu'était le code, quel changement l'a amené) et ne cite aucun numéro de section sans dire ce que la section contient.
7. **Chaque page dessine avec les jetons communs.** Couleurs, tailles, graisses, rayons et durées viennent de `ui/tokens/tokens.css`, dans les deux thèmes; une feuille de style de Studio (`ui/studio/src/styles/`, une couche de cascade par fichier) n'écrit ni couleur, ni hauteur, ni taille de texte qui lui soit propre, ni `!important`. `npm run test:tokens` et `npm run test:studio` refusent une valeur écrite hors des jetons. Une page qui porte les jetons est déclarée dans `ui/tokens/surfaces/`.
8. **Un contrôle échoue à voix haute.** Un test ou un contrôle de construction qui ne peut pas faire son travail s'arrête avec une phrase qui nomme le fichier et la commande à lancer. Aucun ne saute une étape en silence, et aucun ne prend un autre chemin sans le dire.
9. **Une suite ne touche jamais les dossiers de la personne qui la lance.** Chaque script de `test/`, `simulations/` et `scripts/` qui lance le programme le fait sous un dossier personnel propre à son exécution (`usePrivateHome` de `scripts/lib/private-home.mjs`, que `test/lib/harness.mjs` appelle à son import): le registre des dossiers rencontrés (`met.jsonl`), le fichier des autorisations et le cache du programme sont des dossiers de cette exécution, supprimés à sa fin. `runChildSuite`, qui lance chaque suite de `npm run test:core`, et `npm run checks` lancent chaque suite avec ces dossiers sur une sentinelle et font échouer, en nommant les chemins, une suite qui y écrit. `node test/home-guard.mjs <script> [<argument>...]` fait de même pour tout script. Aucun des deux ne transmet l'emplacement du dossier personnel de la personne. docker y garde sa propre configuration (`~/.docker`, dont le contexte nomme le moteur): `npm run checks` la donne, par `DOCKER_CONFIG`, aux seuls contrôles qui demandent le réseau (la matrice de git), et `test/git-matrix.mjs` lancé à la main la lit dans le dossier personnel avec lequel il a démarré.
