# Architecture

*English version: [ARCHITECTURE.md](ARCHITECTURE.md)*

BASE 2.0 est volontairement minimal: un lecteur pur du format, des opérations déclarées dans une seule table (`src/ops/table.mjs`) que lisent la ligne de commande, le serveur et Studio, un programme en un seul fichier (`dist/base.mjs`) sans dépendance externe à l'exécution, un BASE Studio local autonome et des extensions optionnelles isolées sous `contrib/`.

## Invariants de conception

Tout changement du code doit préserver ces invariants:

1. **Autorité de la spécification.** `specs/format.md` et `specs/program.md` sont la seule référence normative. Le programme ne fait rien qu'elles ne disent: pas d'heuristique cachée, d'option non documentée ou de repli silencieux.
2. **Un lecteur pur de l'état.** Toute opération lit les mêmes faits canoniques, que le lecteur de `src/core/m/` calcule en quatre étapes (octets et Unicode; grammaire et tableaux; liens, portées et paquets; livraison et relevés). Pour un état donné du dossier (`disk`, `dir:<chemin>`, `rev:<git>`, `facts:<fichier>`), le lecteur produit à l'octet près les mêmes faits, empreintes d'arbre, empreintes sémantiques et cartes.
3. **Consigne et mécanisme séparés.** Les fichiers `AGENTS.md` et `SKILL.md` portent des consignes; tout autre fichier est une information. Les tableaux vérifiés, la livraison des règles, les témoins d'écriture et le treillis `Effect:` sont calculés par le programme.
4. **Frontières de sécurité fermées par défaut.**
   - `base serve` est en lecture seule par défaut (`--write` pour exposer `keep` et `undo`, `--run` et un fichier d'autorisations, `--allowances <fichier>`, pour lancer des outils).
   - Écritures atomiques en deux temps (`src/ops/change.mjs`, `src/ops/keep.mjs`, `src/core/consent.mjs`, `src/core/lock.mjs`): `change` prévisualise et imprime un témoin `v3:...`; `keep <témoin>` revérifie l'état sous le verrou du dossier (`.base/kept.lock`, créé avec `O_EXCL`), refuse un état périmé (`R05`), écrit les fichiers avec `fsync` et les met en place par lien physique et renommage atomique; un appel d'écriture arrêté à mi-chemin est achevé par le suivant.
   - Confinement strict des chemins et des liens symboliques dans la racine BASE, sur tout ancêtre et sur les chemins `Ignore:`; les chemins de sortie (le fichier de `serve --export`, le magasin d'exécutions de `node scripts/bench.mjs --out`) ne peuvent pas écrire dans l'arbre d'état BASE.
   - Le serveur HTTP écoute uniquement sur `127.0.0.1`, avec un contrôle de l'origine. Chaque requête à laquelle il répond porte un jeton Bearer propre à la session, sauf deux: la page elle-même (`GET /`) et les pages des extensions (`GET /ext/<id>/`) ne contiennent rien du dossier et n'en demandent aucun.
5. **Zéro dépendance à l'exécution.** `dist/base.mjs` tourne sur Node.js 22+ seul, avec toutes les données statiques (`data/MANIFEST`, tables Unicode de la suite, noyaux, messages, `guide.edits` et `studio.html` compilé) incluses dans le fichier unique.
6. **Atelier local autonome.** BASE Studio (`ui/studio/`, compilé en `data/studio.html`) est un seul fichier HTML sans dépendance ni URL externe (sa police de texte, Inter, est embarquée), servi sur `127.0.0.1` avec un jeton Bearer et un lecteur `/docs` de même origine, ou écrit dans un fichier avec `serve --export`.
7. **Constructions reproductibles.** `npm run build:repro` construit le dépôt deux fois, dans deux copies neuves, et compare les octets de chaque fichier: les fichiers construits que liste `BUILT` de `scripts/verify-reproducible.mjs` (`data/studio.html`, `data/guide.edits` et les pages de `npm run build:catalogs`), les programmes que signale `scripts/bundle.mjs` (`dist/base.mjs`, `dist/base-from-1.mjs`) et `dist/SHA256SUMS`.

## Organisation du dépôt

```text
base/
  specs/
    format.md          Standard normatif du format (étapes 1 à 4, constats E101..E341 et N401..N429)
    program.md         Programme de référence normatif (les opérations, CLI, MCP, Studio, R01..R09)
  src/
    core/                  Ce que toutes les opérations partagent, un rôle par fichier
      m/                   Le lecteur pur du format et son unique fonction de carte (program.mjs: tel que le programme l'emploie)
      facts.mjs            Les faits d'un état tels que le programme les utilise: analysés, indexés, hachés
      views.mjs            Les cartes pages-3 d'un état, par l'unique fonction de carte du lecteur
      sources.mjs, git.mjs Un état depuis sa référence (disk, dir:, rev:, facts:), la racine d'un appel, les appels à git
      envelope.mjs         L'enveloppe de chaque réponse et ses refus; text-form.mjs l'imprime en texte
      messages.mjs, hints.mjs
                           Les tables de messages et leur remplissage; le mot le plus proche, les commandes 1.x
      witness.mjs, lock.mjs, consent.mjs
                           Les témoins (v3: d'un changement, r3: d'une exécution), le verrou d'une racine, les étapes de keep et undo
      effect.mjs, tool-script.mjs, subprocess.mjs, run-store.mjs
                           Effets et autorisations, l'exécution d'un outil, les processus enfants, le magasin d'exécutions
      config.mjs, data.mjs, version.mjs
                           La configuration, les fichiers de données que le programme embarque (dont operations.tsv),
                           les numéros de version et la déclaration de conformité
      addresses.mjs, paths.mjs, header.mjs, diff.mjs, find-shape.mjs, text.mjs, hash.mjs, order.mjs,
      collections.mjs      Petites pièces partagées (adresses, gardes de chemins, en-tête de fichier, différence de lignes, UTF-8, SHA-256, ordre des octets)
    ops/                   Les opérations, un fichier chacune: facts, at, find, why, check, change, keep, undo, start,
                           connect, allow, run, test. Les parties des plus grandes sont dans un dossier à leur nom:
      table.mjs            La table unique des opérations: les arguments et les options de chacune, déclarés une fois,
                           et les outils du serveur. Elle n'importe rien; cli.mjs, server/tools.mjs, Studio (par
                           ui/studio/build.mjs) et scripts/extract-data.mjs (face à data/operations.tsv et data/options.tsv)
                           la lisent
      index.mjs            L'appel de chaque opération, lu par cli.mjs comme par server/core.mjs
      apply/               Le changement et son plan, l'état avant et après, la confirmation par témoin,
                           les références qui suivent un déplacement, et edits/<mot>.mjs, un fichier par édition
      at/, find/, check/, test/
    server/                Serveur MCP: tools.mjs (les outils), core.mjs (un appel, une enveloppe; versions du
                           protocole), stdio.mjs, http.mjs (Studio, en-têtes, jeton, /ext-call), export.mjs (--export)
    cli.mjs                Point d'entrée CLI: lit les mots d'un appel, puis le confie à un seul traitement: help,
                           version, data, serve, ou l'opération
    base-from-1.mjs        Entrée du convertisseur autonome de dossiers 1.5.3 vers BASE 2.0
    from-1/                Le convertisseur: le dossier lu et le dossier écrit, l'en-tête 1.5.3, le plan,
                           ce que devient chaque sorte de fichier (carry.mjs), les outils, les textes, les questions
  ui/
    tokens/                Jetons visuels communs à toutes les pages du projet: tokens.css (clair et sombre), base.css,
                           la police de texte Inter (fonts/, OFL-1.1), build-tokens.mjs, contrast.mjs, et surfaces/
                           (un descripteur par page qui porte les jetons)
    studio/                BASE Studio, construit dans data/studio.html
      src/                 main.js (entrée), state.js, render.js (régions), shell.js, navigation.js, write.js (la
                           seule voie d'écriture de la page), rpc.js (le seul endroit qui envoie une requête), et leurs aides:
                           dom.js (la construction du DOM), text.js (UTF-8, ordre des octets, dates), sha256.js,
                           cli-command.js (la commande base d'un appel, tirée de la table des opérations qu'intègre build.mjs)
        screens/           Un rôle par module: folder*.js, page0.js, thing*.js, try*.js, runs*.js, change*.js, docs.js
        components/        Un module par composant partagé: dialogue, feuille de confirmation, différence de document, palette, notification, ...
        styles/            shell.css, controls.css, components.css, screens.css: une couche de cascade chacune
      messages-studio.en.tsv, messages-studio.fr.tsv, messages-studio.de.tsv, messages-studio.it.tsv
                           Les quatre tables de messages de la page
      build.mjs            Construction déterministe -> data/studio.html et les quatre tables dans data/ (ui/studio/build.mjs --check n'écrit rien)
      test/elements.tsv    Registre des identifiants data-el de la page
  data/                    Les fichiers de données que le programme embarque: copies de suite/ et de suite-interface/
                           (dont codes.tsv, operations.tsv, refusals.tsv), une table de messages par langue (messages-en.tsv,
                           messages-fr.tsv, messages-de.tsv, messages-it.tsv), noyaux, guide.edits, studio.html; la source de l'annexe C de specs/program.md
  dist/                    base.mjs (le programme en un seul fichier), base-from-1.mjs (le convertisseur) et SHA256SUMS
  assets/guide/pages/      Le guide, livré comme dossier BASE que nomme base version: ses pages, un fichier chacune, et
                           ses trois fichiers livrés à côté des pages qui les citent; source de data/guide.edits et de
                           l'annexe B
  contrib/                 Modules optionnels isolés (find-bm25f.mjs, find-llm.mjs, conversation-adapter.mjs,
                           studio-cothinker/, sync-feedback.mjs, counterfactual-diff.mjs, ci-impact.mjs,
                           attest-relay.mjs, import-table.mjs, gateway/) et lib/, ce qu'ils partagent
  suite/                   Suite de conformité normative: MANIFEST liste ses fichiers, dont vectors.jsonl.gz, tools.jsonl,
                           nostate.jsonl, notvectors.jsonl, la grammaire de l'annexe A, les tables Unicode, codes, noms, messages
  suite-interface/         Les registres de l'interface (opérations, options, refus, identifiants next:, lignes d'une réponse,
                           sortes, sfold), listés avec leurs empreintes dans son MANIFEST et copiés octet pour octet dans data/
  examples/                Dossiers BASE 2.0 exécutables et vérifiés (dupont-quotes, mountain-hut, cabinet-morel, packs/co-thinking, packs/incident-hygiene)
  docs/                    Documentation publique en anglais et en français (docs/fr/), portail de référence, référence CLI générée
    mechanisms.json        Catalogue des mécanismes, source de docs/mechanisms.md et docs/mechanisms.html
    mechanisms.fr.json     Texte français du catalogue des mécanismes
    mechanisms.html        Le portail de référence hors ligne, en une page: mécanismes, simulations, guides
    simulations.html       Une courte page qui renvoie à la vue des simulations du portail
  scripts/
    bundle.mjs             Assembleur déterministe en un fichier -> dist/base.mjs, dist/base-from-1.mjs, dist/SHA256SUMS
    inline-modules.mjs     L'unique assembleur de modules (une fermeture par module), utilisé par bundle.mjs, ui/studio/build.mjs
                           et build-catalogs.mjs
    guide-change.mjs       Les pages du guide (assets/guide/pages/) et le format des lignes de data/guide.edits,
                           communs à bundle.mjs et extract-data.mjs
    verify-reproducible.mjs Vérificateur de reproductibilité octet pour octet
    extract-data.mjs       Copie suite/ et suite-interface/ dans data/, écrit l'annexe C de specs/program.md depuis data/
                           (scripts/extract-data.mjs --from-data) et tient les registres à leurs règles (avec --check)
    suite/                 Le générateur de la suite (generate.mjs), qui réécrit suite/, cartes comprises
    build-catalogs.mjs     Le portail docs/mechanisms.html, la page de renvoi docs/simulations.html, docs/mechanisms.md,
                           docs/simulations.md et les pages de référence CLI, depuis leurs sources (scripts/build-catalogs.mjs --check)
    portal-client.js, portal.css, portal-strings.json
                           Script de navigateur, feuille de style et textes d'interface du portail, intégrés par build-catalogs.mjs
  simulations/
    catalog.json           Catalogue des simulations de profils
    catalog.fr.json        Texte français du catalogue des simulations
    run.mjs                Banc de simulations
  test/
    test-all.mjs           Orchestrateur de npm run test:core: ses propres groupes, puis chaque suite ci-dessous en processus enfant
    probes.mjs             Sondes adversariales, sécurité, concurrence, treillis d'effets et passage à l'échelle
    simulations.mjs        Parcours bout en bout en conditions réelles
    test-surfaces.mjs      Suite des surfaces: indices, refus et leurs arguments, sorties, tables de messages (CLI et serveur)
    test-from-1.mjs        Suite du convertisseur sur les jeux d'essai 1.5.3 (test/fixtures/folders-1.5.3.json)
    test-contrib.mjs       Tests de parité JS + Python et de sécurité des modules contrib (annex-d.py est la version Python)
    test-build-scripts.mjs L'assembleur de modules, les modes de contrôle des scripts de construction, l'encodage de guide.edits
    test-tokens.mjs        Jetons visuels: contraste dans les deux thèmes, sortie déterministe, chaque page sur les jetons communs
    test-guide-assets.mjs  Les trois fichiers que livre le guide
    test-studio-units.mjs  Tests unitaires de Studio: le registre des data-el comparé à la source, les tables de messages, les modules et composants exécutés dans Node
    e2e/                   Suite navigateur (npm run test:e2e), dans Chromium sans interface
      run.mjs              Joue les parcours, puis balaie les écrans de states.mjs à chaque largeur, thème et langue
      journeys/            Les parcours, listés dans index.mjs (un fichier peut en contenir plusieurs): Studio, puis le
                           portail, les deux fiches et le panneau; flow.mjs est ce que partagent les parcours guidés
      fixtures.mjs, states.mjs, lib/
                           Les dossiers d'essai, les états du balayage, et les aides pour le navigateur, le serveur et les invariants
    lib/                   Le harnais unique des suites (harness.mjs), un petit DOM pour Node, lecteurs de CSS et de police
    run-conformance.mjs    Exécuteur de la suite de conformité normative (suite/MANIFEST et tous les fichiers de vecteurs)
    verify-docs.mjs        Vérificateur global: liens, typographie, paires EN/FR, comptes du registre de preuves, REUSE, paquet, exemples et extraits en direct
  LICENSES/                Le texte de chaque licence que nomme REUSE.toml
  REUSE.toml               La licence et le droit d'auteur de chaque fichier
  .github/                 Les flux de travail de l'intégration continue et d'une publication, les formulaires d'un
                           signalement et d'une demande de fusion, CODEOWNERS et les réglages de Dependabot
```

## Dépendances

Les imports vont dans un seul sens, des surfaces vers le lecteur:

- `src/core/` n'importe que `src/core/` et les modules intégrés de Node.js.
- `src/ops/` importe `src/core/` et lui-même; `src/ops/table.mjs` n'importe rien.
- `src/server/` et `src/cli.mjs` importent `src/ops/` et `src/core/`; le serveur n'importe jamais `src/cli.mjs`.
- `src/from-1/` et `src/base-from-1.mjs` n'importent que `src/core/`.
- `ui/studio/src/` n'importe que `ui/studio/src/`: ce dont la page a besoin du programme (ses messages, la table des opérations) est intégré par `ui/studio/build.mjs`.

`.dependency-cruiser.cjs` écrit ces règles, et `npm run check:rules` compte leurs violations (`layering`): aucune dans `src/`.

## Frontière des extensions

Le cœur `dist/base.mjs` ne détient aucune clé d'API, n'appelle jamais de modèle de langage et n'importe aucun paquet tiers. Les capacités optionnelles qui parlent à des modèles ou à des passerelles externes vivent hors du cœur, sous `contrib/`, et communiquent par des points d'entrée JSON ou HTTP documentés (`--finding`, le `node scripts/bench.mjs --play` du banc, `/ext-call`). Un crochet Git de pré-commit qui lance `base check` est décrit dans le guide.
