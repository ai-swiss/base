---
track: science
audience: "audit, recherche, ingénierie"
role: audit-record
next: "docs/fr/limites.md, docs/fr/conformite.md"
---
# Registre de preuves (BASE 2.0)

*English version: [docs/evidence.md](../evidence.md)*

Cette page consigne ce qui est vérifié automatiquement sur BASE `2.0.0` (édition `2.0-draft.1` du standard, livrée sans gel formel séparé) par `npm run check:all`, ce qu'établit la suite de conformité elle-même, et ce qui n'est **pas** revendiqué.

## 1. Double construction reproductible (`npm run build:repro`)

`scripts/verify-reproducible.mjs` lance deux constructions propres successives dans le même environnement. Il compare octet pour octet l'empreinte SHA-256 de chaque fichier que les deux constructions écrivent: `data/studio.html`, `data/guide.edits`, `data/checks.json`, `data/statements.tsv`, `data/kernels.tsv`, `data/platforms.tsv`, `dist/base.mjs`, `dist/base-from-1.mjs`, `dist/SHA256SUMS`, `docs/mechanisms.html`, `docs/simulations.html`, `docs/mechanisms.md`, `docs/simulations.md`, `docs/cli-reference.md`, `docs/fr/reference-cli.md`, `docs/evidence.md`, `docs/fr/preuves.md`, `START-HERE.md`, `START-HERE.de.md`, `START-HERE.fr.md` et `START-HERE.it.md`. Sous `--check-committed`, il les compare aussi aux fichiers enregistrés dans Git. Cette liste est celle que tient le script; toute autre page qui nomme les fichiers reproductibles renvoie ici. La reproductibilité multi-OS et multi-Node est vérifiée quand GitHub Actions lance `.github/workflows/ci.yml` sur Ubuntu (Node 22, Node 24) et macOS (Node 22).

L'empreinte de la publication est inscrite dans `dist/SHA256SUMS` et contrôlée à chaque construction.

## 2. Pyramide de vérification automatisée (`npm run check:all`)

| Niveau | Commande | Portée vérifiée localement |
| --- | --- | --- |
| Accord de la spécification et des données | `node scripts/extract-data.mjs --check` | N'écrit rien. Les fichiers que `data/` copie de `suite/` et des registres de `suite-interface/` (chaque `MANIFEST` compris) sont octet pour octet leurs sources; les tables, l'aide et les empreintes de l'Annexe C, les noyaux et les pages du guide de l'Annexe B dans `specs/program.md` sont ce que `--from-data` écrit depuis `data/` et le guide; les registres tiennent leurs règles (le registre des refus est fermé, chaque message anglais a sa ligne française, chaque identifiant `next:` a sa phrase). Chaque fichier qui diffère est nommé, et l'exécution s'arrête avec le code `1`. |
| Fichiers construits conformes à leurs sources | `npm run check:build` | N'écrit rien. `data/studio.html` et les quatre tables de messages qui l'accompagnent sont la construction de `ui/studio/`. `docs/mechanisms.md`, `docs/simulations.md`, `docs/cli-reference.md`, `docs/fr/reference-cli.md` et le portail de référence hors ligne `docs/mechanisms.html` sont la construction de leurs sources JSON et Markdown et de la sortie de `dist/base.mjs help`. Le portail tient en une page: le catalogue (32 mécanismes en 6 piliers), les 30 simulations de profils et les guides en français et en anglais. `docs/simulations.html` est une courte page qui y renvoie. Chaque fichier qui diffère est nommé, et l'exécution s'arrête avec le code `1`. |
| Construction reproductible | `npm run build:repro` | Deux constructions consécutives produisent les mêmes empreintes SHA-256 pour les fichiers listés à la [section 1](#1-double-construction-reproductible-npm-run-buildrepro). |
| Cœur, Contrib et unités de Studio | `npm run test:core` | `test/test-all.mjs` lance 149 groupes de tests, une ligne chacun dans la liste sous ce tableau. |
| Studio et les autres pages dans un navigateur | `npm run test:e2e` | 49 parcours de Studio dans Chromium sans interface (Playwright), aux largeurs 390, 1024, 1280 et 1440 px, en clair et en sombre, en français et en anglais, axe-core WCAG 2.2 A et AA sans aucune violation, les 238 identifiants `data-el` du registre tous dessinés. 4 autres parcours jouent les pages hors de Studio: le portail de référence, la fiche de proposition, la fiche de décision et le panneau du Compagnon. |
| Sondes adversariales et sécurité | `npm run test:probes` | 27 sondes (`P01` à `P27`): refus `R01` à `R07`, treillis `Effect:` en 11 points, verrou exclusif et annulation atomique, refus d'écriture via liens symboliques et `Ignore:` (`P21`), vérification de lien et SHA-256 des blobs `runs` (`P22`), constats `R03` et pages du guide lues sans installation (`P23`), inclusion à 1 saut des tableaux cités par une règle et `find` (`P24`), préservation des `move` ne changeant que la casse (`P25`), confinement des sorties face aux liens symboliques pendants (`P26`), évaluation `BigInt` à 60 chiffres des décimaux et unités dans `Ranges:` (`P27`), banc 500 objets. Les refus `R08` (un module a échoué) et `R09` (un défaut du programme) sont exercés par la suite des surfaces, `test/test-surfaces.mjs`. |
| Parcours bout-en-bout | `npm run test:simulations` | 16 parcours déterministes CLI, MCP stdio, HTTP Studio, multi-racines, Compagnon (`studio-cothinker`), magasin d'exécutions, registre de travail et synchronisation de tickets (`W1` à `W16`). |
| Banc de profils (palier 0) | `npm run sim -- --tier 0` | 30 scénarios (`SIM-01` à `SIM-30`) répartis sur 6 profils: 15 s'appuient sur les parcours `W*` et 14 exécutent des parcours de protocole écrits dans le banc lui-même; la simulation qui porte `no_tier0` dans le catalogue n'affirme rien sur ce banc et se décide en conversation seule, par ses scènes. Avec `--out <dossier>`, chacun de ces 14 parcours de protocole écrit une entrée `base.run-store.v1`; les 15 parcours `W*` n'en écrivent pas. |
| Suite de conformité normative | `npm run test:conformance` | Vérification SHA-256 de `suite/MANIFEST` (22 fichiers), `15 047/15 047` vecteurs de format (dont `2 717/2 717` cartes identiques octet pour octet), `111/111` vecteurs d'outils (`fits`/`cellForm`), `100/100` vecteurs d'états invalides (`noState`), `23/23` remplacements de noms non UTF-8 (`names.tsv`) et `85/85` lignes négatives refusées (`notvectors.jsonl`). |
| Documentation et licences | `npm run test:docs` | `test/verify-docs.mjs` lance les contrôles listés sous ce tableau, groupés par ce qu'ils tiennent. |
| Règles du dépôt et plafonds | `npm run check:rules` | `scripts/check-rules.mjs` tient chaque compte de `rules/ceilings.json` (erreurs de type, constats des linters, complexité, duplication, couches, code mort, suppressions et couverture de licence notamment) à son plafond ou en dessous. Un compte ne monte jamais, un plafond resté au-dessus de son compte échoue tant qu'il n'est pas abaissé, et un fichier que la liste ne nomme pas a un plafond de zéro. Un plafond peut rester au-dessus de zéro: la règle tient qu'aucun ne monte. |
| Avis de sécurité connus et reçu de la porte | `npm audit --audit-level=low` | `scripts/gate.mjs` contrôle `package-lock.json` sur la base d'avis de npm et sur la base OSV, refuse un arbre de travail qui n'est pas propre et écrit un reçu lié à l'arbre Git sur lequel il a tourné (`node scripts/gate.mjs --receipt` l'affiche). Lancé pour un correctif, il inscrit aussi que chaque test nommé échouait avant le correctif. |

### Groupes de `npm run test:core`

Groupes en ligne et suites indexées:

1. CLI: `version`, l'usage que `base` affiche sans mot, et les fichiers de données embarqués dans le programme (`test/test-all.mjs`).
2. Guide: `start`, puis tout `guide.edits` (46 pages de guide + 3 actifs = 49 entrées), dont les 46 pages sont 41 pages Markdown et 5 modèles JSON, puis `check` et l'autotest de `prog.mjs` (`test/test-all.mjs`).
3. Opérations de lecture et d'écriture: `facts`, `at`, `find`, `why`, `change --from`, `check`, `test`, et les éditions `row`, `set`, `move` et `record` (`test/test-all.mjs`).
4. Récupération d'un paquet Git en direct et `check --behind` (`test/test-all.mjs`).
5. Outils: le refus `R06` sans autorisation, une exécution une fois autorisée par `base allow`, et le passage des valeurs de `run` (`test/test-all.mjs`).
6. Serveur MCP stdio: `initialize`, `tools/list`, `tools/call` de `check`, et `R06` sur `keep` (`test/test-all.mjs`).
7. Serveur HTTP de Studio (`GET /`, `GET /studio-config`, `GET /docs`, `POST /mcp` avec son jeton porteur) et `serve --export` (`test/test-all.mjs`).
8. Les sondes de `test/probes.mjs`, listées à la ligne «Sondes adversariales et sécurité».
9. Les parcours de `test/simulations.mjs`, listés à la ligne «Parcours bout-en-bout».
10. Suite de l'interface (`test/run-interface.mjs`): chaque clause de la partie interface du texte du programme est nommée par un vecteur de `suite-interface/`, en six familles (requêtes et lignes, paires avec impression et témoin, formes des résultats, résultats de `at <partie>`, les huit lois, outils), chacune échouant sur un défaut semé dans le programme de référence; un vecteur que le programme ne passe pas encore est marqué connu avec son entrée de défaut.
11. Suite de l'interface par la porte du serveur (`test/run-interface.mjs --door server`): chaque vecteur qui a un équivalent sur le serveur est joué comme un appel `tools/call` d'un serveur lancé pour lui et donne le résultat de la ligne de commande, comme le demandent les deux portes de la partie interface; chaque famille y échoue aussi sur son défaut semé, et un vecteur sans équivalent est sauté avec sa raison.
12. Promesses de la vision (`test/promises.mjs`): chaque promesse jouée sur le programme d'aujourd'hui, les options de son cas nommant l'énoncé `P.<id>` de `data/statements.tsv` qu'elle tient, chaque échec connu compté avec son constat.
13. Besoins de la refonte (`test/needs.mjs`): chaque besoin que la refonte touche, tenu sur le programme d'aujourd'hui, les options de chaque cas nommant les énoncés de `data/statements.tsv` qu'il tient; un échec connu est compté avec son constat, et un besoin que seul un modèle en direct peut trancher est une conversation de `simulations/conversations.json`, signalée en attente et jamais comptée comme une réussite.

Suites de fichiers déclarées par une ligne `// check:` (générées entre les deux marques ci-dessous par `node scripts/build-evidence-groups.mjs`):

<!-- groups:begin -->
1. Suite des surfaces (`test/test-surfaces.mjs`): indices, refus, réponses de ligne, autorisations, messages, accord spécification et données.
2. Suite du convertisseur (`test/test-from-1.mjs`): les deux dossiers 1.5.3 traités en exemple dans la spécification (section «Coming from the last public release», venir de la dernière publication), l'ancien `CLAUDE.md`, les textes repris qui nomment encore `.ai/`, les refus du convertisseur avec l'indice pour un espace de travail (`base.workspace.json`), un paquet sans dépendance.
3. 64 tests Contrib (`test/test-contrib.mjs`): parité JS et Python, écart contrefactuel, revue CI, relais d'attestation cryptographique, et backend du co-penseur Studio.
4. Tests des scripts de construction (`test/test-build-scripts.mjs`): un seul assembleur de modules, les modes `--check`.
5. Tests des jetons visuels (`test/test-tokens.mjs`): contraste de chaque paire dans les deux thèmes, sortie déterministe.
6. 35 tests des actifs du guide (`test/test-guide-assets.mjs`: refus et compte de l'autotest du registre de travail, rendu de la fiche de décision, empreinte des fiches, fichiers des pages du guide et leur construction, modèles du registre comparés à ce que le programme écrit).
7. 121 tests unitaires de Studio (`test/test-studio-units.mjs`: le registre des 238 identifiants `data-el` comparé à la source, parité EN/FR des TSV, zéro URL externe, les modules et composants de la page exécutés dans Node).
8. Tests de la chaîne de publication (`test/cases/release-chain.mjs`): les étapes des workflows exécutées contre un `gh` de substitution.
9. Tests de l'acompte de la cabane (`test/cases/examples-hut-deposit.mjs`): le taux d'acompte vit seulement dans la table vérifiée, et l'outil le lit.
10. Tests des outils d'exemple (`test/cases/examples-tools.mjs`): chaque script d'exemple suit la table qu'il calcule.
11. Tests de confinement (`test/cases/paths-containment.mjs`): chaque écriture du programme et du convertisseur reste dans sa racine, et les attaques relevées par la revue sont refusées.
12. Tests de l'ordre des octets (`test/cases/format-byte-order.mjs`): condensés, tris et recherches d'intervalles suivent l'ordre des octets UTF-8.
13. Tests de l'entrée des faits (`test/cases/format-facts-input.mjs`): un texte de faits est lu comme octets, et ses parties forment un arbre de racine `.`.
14. Tests de la différence de lignes (`test/cases/format-line-difference.mjs`): mémoire bornée, même sortie que l'algorithme décrit.
15. Tests de l'annexe A (`test/cases/format-grammar.mjs`): chaque ligne que le lecteur accepte dans les vecteurs suit la grammaire.
16. Tests de l'oracle (`test/cases/format-oracle.mjs`): aucun octet de `test/oracle/cp5/` ne change, l'oracle lit chaque vecteur de la suite comme `src/core/m.mjs`, et le correctif de l'ordre des octets, sa seule différence connue avec le lecteur antérieur, tient.
17. Tests du nouveau lecteur de référence (`test/test-m.mjs`): le lecteur de `src/core/m/`, construit à côté du lecteur actuel, sur ses propres cas, les strates de l'annexe Datalog, les propriétés des strates, du texte transporté et de la normalisation, et un échantillon de la preuve que le texte transporté ne change jamais la livraison (`test/t12/`).
18. Tests du générateur de la suite (`test/test-suite-gen.mjs`): chaque loi de conservation face au lecteur antérieur attrape un défaut semé dans le lecteur, un vecteur retiré sans sa ligne de retrait fait échouer le manifeste, et le différentiel YAML échoue sur un en-tête que deux processeurs lisent autrement.
19. Tests du banc de simulations (`test/test-simulation-bench.mjs`): aucune clé de fournisseur ne part vers un autre hôte, `--failed` converge, l'index du registre des exécutions.
20. Tests de la bibliothèque de scènes (`test/cases/scenes-build.mjs`): chaque scène de `simulations/scenes/` a sa forme et nomme des énoncés, des contrôles de notation et des simulations qui existent, et son dossier se construit par le chemin d'écriture public, dans l'état que nomme son départ et avec l'empreinte de `folders.tsv`.
21. Tests des relevés de conversation (`test/cases/scenes-readings.mjs`): les contrôles à règle d'une conversation jouée notés avec node seul, et un dossier d'enregistrements notés lu dans les relevés de ses contrôles de conversation et de son noyau.
22. Tests des courses de Studio (`test/cases/studio-races.mjs`): une réponse tardive ne tombe jamais sur un autre dossier, les refus s'affichent, les pluriels suivent le nombre.
23. Tests des bibliothèques de test (`test/cases/instrument-test-libs.mjs`): le faux document, le lexer, le lecteur de polices, les lecteurs des contrôles de pages, les noms d'entrées.
24. Tests du harnais de la suite de navigateur, sans navigateur (`test/cases/instrument-e2e-harness.mjs`): attentes, registre, appels de fixtures, fermetures, liste des parcours, remise en état, fautes de la barre, noms de fichiers.
25. Tests de l'écran Dossier de Studio (`test/cases/studio-folder-screens.mjs`): les termes du registre, les phrases françaises, les règles d'aspect.
26. Tests des écrans Chose, Essayer et Modifications de Studio (`test/cases/studio-thing-try-change-screens.mjs`).
27. Tests des écrans Exécutions et Docs de Studio (`test/cases/studio-runs-docs-screens.mjs`).
28. Tests de l'index des contrôles (`test/test-checks.mjs`): les axes jugés, les énoncés tenus, les niveaux calculés.
29. Tests du lanceur des contrôles (`test/test-checks-runner.mjs`): les sélections, les échecs connus, les filtres des lanceurs, les gardes des scripts.
30. Tests des relevés (`test/test-checks-readings.mjs`): la veille et ses relevés, la matrice git et son enveloppe.
31. Tests des contrôles honnêtes (`test/cases/instrument-honest-gates.mjs`): le harnais, le lexer, les vecteurs ouverts, l'étape DCO, l'annexe D sous un Python plus ancien et un fichier de `test/cases/` qu'aucun lanceur ne joue échouent chacun quand il le faut.
32. Tests du domicile privé (`test/cases/instrument-private-home.mjs`): la garde nomme un fichier écrit dans le dossier personnel, de configuration ou de cache de la personne; `runChildSuite` et le lanceur des contrôles font échouer une suite qui y écrit; chaque point d'entrée qui lance le programme tourne sous un domicile qui lui est propre.
33. Tests du balayage des opérations (`test/cases/operations.mjs`): `at`, les remarques de `check`, les mots de `find`, `check --packages --behind`, les comptes des exemples de recherche joués et l'historique de `why`.
34. Tests des fichiers GitHub (`test/cases/ci-github-files.mjs`): chaque job a une limite de temps, l'analyse des secrets échoue en cas de doute, les fichiers de secrets sont ignorés, les formulaires de signalement.
35. Tests de la porte (`test/cases/gate.mjs`): la porte joue les étapes de ci.yml dans leur ordre, une étape ajoutée y est jouée, un arbre sale, une étape qui échoue ou une étape qui change l'arbre n'a pas de reçu, le reçu d'un autre arbre ne compte pas, et --fails-before ne donne un reçu que si chaque test nommé échoue contre le code d'avant son correctif.
36. Tests du balayage du serveur (`test/cases/server-hardening.mjs`): notifications avec un identifiant, pages d'extension, corps au-delà de la taille permise, erreurs sur la sortie d'erreur.
37. Un serveur qui dure répond comme un serveur neuf (`test/cases/server-fresh-state.mjs`): quand une entrée de l'état en vigueur bouge (une référence sous reftable ou symbolique, un fichier d'assistant, le magasin de côté, un `.gitattributes` imbriqué, la configuration de git), la réponse suivante est celle d'un processus neuf, et le serveur ne garde aucun état en vigueur d'un appel à l'autre.
38. Tests du balayage du cœur (`test/cases/core-modules.mjs`): les défauts mineurs des modules du cœur, chaque cas échouant sur le code d'avant sa correction.
39. Tests du JSON strict (`test/cases/strict-json.mjs`): chaque texte JSON que le programme lit hors de l'appel passe par le seul lecteur strict, qui refuse une clé donnée deux fois, une imbrication trop profonde, un demi-codet isolé et un texte trop long, à chaque endroit qui en lit un.
40. Tests de l'état convenu (`test/cases/agreed-state.mjs`): les liaisons git et simple, la chaîne des états convenus, le magasin annexe, `kept.lock`, la fiche de la personne et la table fermée des appels à git.
41. Vérificateur de modèle de la couche sous le consentement (`test/cases/consent-model.mjs`): tous les entrelacements et points de panne des écritures dans ses bornes, avec les trois scénarios de la vérification; aucune énumération plafonnée.
42. Le chemin d'écriture sous consentement, tel que la dernière revue l'a laissé (`test/cases/consent-write-path.mjs`): `undo` et `undo --drop` attendent `kept.lock`, une panne après le commit dit quels chemins n'ont pas été placés, une finition concurrente ne place jamais d'anciens octets sur un keep en cours, et aucun verrou ni fichier temporaire ne reste.
43. Tests de panne de la couche sous le consentement (`test/cases/consent-crash.mjs`): un keep tué par SIGKILL avant chacun de ses appels, dans chaque liaison, est achevé par l'appel d'écriture suivant et laisse chaque fichier nommé aux octets convenus.
44. Tests de la couche du consentement (`test/cases/consent-layer.mjs`): keep termine d'abord un keep interrompu, undo vérifie avant d'écrire, le retour après un outil passe par la routine de placement, le magasin des retraits garde chaque octet que l'état convenu ne peut pas rendre.
45. Tests de la liaison git (`test/cases/git-binding.mjs`): les verrous de git attendent leur délai puis refusent busy, change nomme commit et not_agree, why appelle rev-parse une fois.
46. Tests de la forme des réponses (`test/cases/answer-members.mjs`): les membres de chaque réponse dans l'ordre du texte de l'interface, les lignes d'état et les refus avec leurs identifiants next.
47. Tests des consultations (`test/cases/lookups-in-force.mjs`): les réponses sur l'état en vigueur, `--state in-force`, le bloc proposé, pas en vigueur, et les indications.
48. Tests des appels qui écrivent (`test/cases/answer-writes.mjs`): les membres de change, keep et undo, et l'enveloppe d'un appel qui écrit telle que l'appel laisse le dossier.
49. Tests de run (`test/cases/run-answers.mjs`): l'ordre des contrôles de run, une exécution qui dépasse son délai rendue comme un résultat, les membres de sa réponse.
50. Tests des décisions de la version (`test/cases/cross-cutting-rulings.mjs`): la ligne de `serve --export` compte les textes qu'elle contient, le verrou du journal d'audit resté en place a son propre conseil, `fetch` lit l'étiquette dans un dépôt à lui et n'écrit rien chez le détenteur, `dead-ignore` nomme la ligne à retirer et la valeur qui la couvre, un libellé en plusieurs langues, les pages d'extension encadrées par le Studio seul, un mauvais type de média refusé, une erreur inattendue en R09 sans argument, des voies qui se recouvrent par segments de chemin, les appels qui nomment une option retirée, la table des fichiers de harnais de START-HERE.
51. Tests du rejeu de find (`test/cases/find-replay.mjs`): le rejeu du banc convertit un dossier avec le témoin et s'arrête sur un refus du convertisseur, une ligne d'exemple à deux cibles appartient aux deux façons de travailler.
52. Tests de keep bloqué (`test/cases/keep-blocked-paths.mjs`): un chemin laissé bloqué garde son intention, chaque réponse dit `placing-incomplete`, le rejeu ou l'appel d'écriture suivant le place, les octets enregistrés entre-temps restent; le fichier de harnais sous un nom à point dans les deux liaisons.
53. Tests de la routine de placement (`test/cases/placing-routine.mjs`): un lien qui échoue pendant le placement remet les anciens octets sous leur nom avant que rien de ce qui a été mis de côté soit supprimé; si le lien de retour échoue aussi, ils restent dans `aside/` et chaque réponse dit `placing-incomplete`; un keep laissé bloqué, rejoué avec les mêmes `--edits`, place les octets acceptés sans nouveau oui.
54. Tests des refus de run et at (`test/cases/run-at-refusals.mjs`): R01 `form` donne la valeur telle qu'elle est écrite, R02 `kind` l'adresse seule, les refus de `run` et leurs lignes, aucune page là où aucune déclaration ne gouverne une partie.
55. Arrêts de run et portes de at (`test/cases/run-stops.mjs`): pour chaque état du dossier, fichier d'autorisations, porte et niveau, la porte de at est la première ligne de sa table qui tient, et run s'arrête là.
56. Tests de la recherche (`test/cases/find-two-layers.mjs`): le pliage et les mots, `--exact`, les quatre lois sur chaque chercheur, le chercheur `words-1`, `--kind`, le catalogue par partie et le registre des chercheurs.
57. Tests des noyaux (`test/cases/kernels-start-version.mjs`): `start` écrit le noyau de la langue de l'appel et la variante des pages avec `Vues:` en français, `keep` retire les modifications proposées par `start`, `version` liste les quatre fichiers de noyau, la langue du dossier lue dans un noyau remis en forme, les instructions du serveur avec les noms des dossiers en tête.
58. Tests de connect (`test/cases/connect-harness.mjs`): `base connect <harness>`, l'affichage de `start` qui le nomme sous les marques du registre des fichiers de harnais, les trois remarques de `check` sur la racine, l'identifiant `next:` `no-kernel`.
59. Réglages de harnais (`test/cases/harness-settings.mjs`): les trois lecteurs, le test de couverture sur chaque vecteur de `suite-interface/cover.tsv` et sur des graphies engendrées, les causes, les registres et leur fraîcheur, `connect <harnais> --settings` pour chaque harnais avec ses brouillons propres selon la détection de BASE et chacun de ses fichiers dit à part, une fusion qui garde ce que la personne a écrit, et un fichier de réglages refusé par le serveur.
60. Les modèles de lecture des surfaces de harnais (`test/cases/harness-models.mjs`): le modèle de chaque surface dont le harnais est joué, Claude Code et la CLI de Cursor, est tenu cas par cas par des relevés du harnais réel dans `data/readings.tsv` sur la version que nomme `data/harness-drafts.tsv`, aucun de plus de quatre-vingt-dix jours avant la ligne la plus récente; le contrôle refuse un modèle sans relevé, un relevé d'une autre version ou d'une autre décision, un dernier relevé qui diffère, un relevé ancien, des lignes sans version ou à deux versions, et une version nommée là où rien n'est joué.
61. Les graphies d'un chemin gardé dans les réglages de harnais rédigés (`test/cases/harness-settings-spellings.mjs`): chaque graphie qu'un volume ouvre comme un fichier de réglages de harnais, un dossier de hooks, `.git` ou `.base` (casse, repliement Unicode, points et espaces finaux, antiliants, noms courts, flux) est demandée ou refusée par chaque fichier rédigé qui dit le tenir, comme en décide le modèle de lecture de la surface qui le lit, et la colonne `expressed` dit ce que dit ce modèle; un fichier qui dit ne pas pouvoir en laisse passer une; les textes du dossier et ceux qui attendent sous `.proposed/` restent libres.
62. Tests des exemples (`test/cases/examples-shipped.mjs`): chaque exemple est valide, ne contient aucun `CLAUDE.md`, déclare la ligne `Effect:` de chaque outil, est accepté et testé comme une personne le fait, porte le noyau de la version octet pour octet; l'exemple français compris.
63. Contrôles du portage du noyau (`test/kernel-port.mjs`): les noyaux face aux textes de l'état de travail antérieur dont ils sont portés, les variantes des pages, les budgets de mots, la table des noyaux, les cartes, les pages START-HERE, les appels retirés et enregistrés; son autotest repère chaque cassure qu'il sème.
64. Démarrage rapide joué (`test/quickstart-play.mjs`): les pages de démarrage rapide en anglais et en français jouées telles qu'écrites, et le premier écran de chaque README.
65. Tests du serveur (`test/cases/server-protocol-eras.mjs`): les deux époques du protocole tirées de son registre, les instructions, le fichier des autorisations et la ligne qu'il demande, le journal d'audit, `--pin`, `--folders`, et les liaisons à la boucle locale ou à une prise privée seulement.
66. Tests de l'unité passerelle (`test/cases/contrib-gateway.mjs`): certificats clients et en-tête du sujet, journal d'audit contre son schéma, mots en lecture seule, fichier de conteneur, latence, recette OAuth.
67. Tests des outils du serveur de cette édition (`test/cases/server-tools.mjs`): les outils de l'interface et leurs schémas, change, keep et undo sans membre de la construction, la porte d'un serveur sans écriture, `check` avec packages et behind, `from` et `put` confinés au dossier servi, les fichiers qu'un serveur laisse au terminal, et les pages d'un keep à côté d'un paquet monté.
68. Les graphies d'un chemin gardé à la porte du serveur (`test/cases/server-door-spellings.mjs`): des variantes tirées d'une graine de chaque chemin que la porte garde (casse, NFD, points et espaces finaux, barre oblique inverse, noms courts, flux, noms de périphérique, caractères invisibles, ß et ﬁ) sont refusées, écrites, posées ou déplacées, et les écritures légitimes passent.
69. Tests des commandes retirées (`test/cases/cli-withdrawn.mjs`): les trois commandes et l'option de `check` retirées avant cette version ne sont plus des mots de la ligne de commande, l'aide n'en cite aucun, les registres marquent leurs lignes comme retirées, et les mots de l'édition précédente renvoient à `change`.
70. Tests des appelants de contrib (`test/cases/contrib-modules.mjs`): aucun mot de l'état de travail antérieur, ci-impact sur change --from, sync-feedback par change et keep, le relais sur les outils de cette édition.
71. Tests de la clause d'exécution (`test/cases/run-coverage-allowances.mjs`): la couverture par niveau et par porte, les lignes d'autorisation, les valeurs par leur nom, le témoin d'exécution, la copie privée du code d'un outil, et `wrote:`.
72. Tests de `at` et de `why` (`test/cases/at-why.mjs`): `at <part>` imprime la page, `--brief`, et `why` avec la règle seule.
73. Tests de l'outil de banc (`test/cases/bench-tool.mjs`): les six options sorties de `test` passent par `scripts/bench/`.
74. Tests de la liste des paquets (`test/cases/packages-check.mjs`): `check --packages` et `--behind`, qui n'interroge que les hôtes de `behind_hosts`.
75. Paquets montés et pages `change --from` (`test/cases/packages-change-from.mjs`): vérification d'épinglage, avis d'étiquette déplacée et comparaison de pages.
76. Accords, rejeu et provenance (`test/cases/consent-agreements.mjs`): rejeu de `keep` avant lecture de `--edits`, liste `change --back`, `kept:<witness>` et provenance `who`.
77. Discipline d'écriture, verrous et audit du magasin (`test/cases/write-lock.mjs`): écritures atomiques vérifiées, barrière d'import statique, `objects/` immuable, levée de verrou périmé et git signé.
78. Vérificateur de fautes et verrous (`test/cases/write-path-verifier.mjs`): fautes persistantes et ambiguës, reprise de données tronquées et invariants de verrou.
79. Preuves différentielles de port et d'isolation (`test/cases/write-path-proofs.mjs`): juge unifié, mutations, isolation et sonde d'arrêt sur verrou.
80. Injection de fautes sur port réel (`test/cases/consent-fault-injection.mjs`): pannes et fautes d'entrée/sortie sur le port disque réel.
81. Synchronisation, environnement et reprise (`test/cases/sync-services.mjs`): sondes d'environnement, lignée de conflits, chemins déplacés, reprise de fourche et fichiers étrangers.
82. Windows et classes d'échec système (`test/cases/platform-windows.mjs`): échappement shell, `CONIN$`/`CONOUT$`, matrice `convert.c`, ACL, tubes nommés, réessais de liens et limites de chemin.
83. Une ligne de commande pour cmd.exe (`test/cases/cmd-quoting.mjs`): `cmdExeArguments` met entre guillemets le chemin d'un programme et ses arguments, de sorte que cmd.exe et la bibliothèque C de Windows rendent chaque mot tel qu'il est donné, virgules, espaces, `&`, `^`, `%` et guillemets compris, sur des mots semés lus par un modèle de cmd sur chaque système et par cmd.exe lui-même sous Windows.
84. Cas produit des copies en conflit (`test/cases/conflict-copies.mjs`): les motifs des services vivent dans `data/conflict-names.tsv` (anneau produit), jamais dans `suite/`.
85. Écritures d'en-tête et sous-ensemble fermé (`test/cases/header-writes-and-remarks.mjs`): `setHeaderKey` retire des blocs entiers et le sous-ensemble YAML fermé refuse les scalaires opaques mal formés avec `E250`.
86. Tests par propriétés semés du lecteur (`test/property-reader.mjs`): totalité et déterminisme sur des dossiers semés.
87. Cas lecture (`test/cases/format-reading.mjs`): lecture sans lien, analyseurs linéaires d'en-tête et de `BASE:`, pliage par tranches, poursuite sur `E116`, localité d'édition, dates UTC et réponses identiques au bit près.
88. Cas format (`test/cases/answer-format.mjs`): schéma JSON d'enveloppe depuis `results.tsv`, enveloppes en objets nommés, `lines: <n>` et `end of print`, séparation des copies en conflit et `met_nothing`.
89. Cas refus (`test/cases/refusals-registry.mjs`): mots retirés des éditions antérieures, seuil de ligne proche, unicité et issues par porte du registre des refus, et filtrage serveur de `next:`.
90. Cas accueil (`test/cases/connect-start-completions.mjs`): fusion JSON et fragments de `connect`, ordre de langue, `start` et signature d'édition antérieure, complétions shell et remarques de harnais.
91. Cas entrée (`test/cases/pages-entry.mjs`): ancres du registre sans programme et contrôles de `START-HERE` et `docs/fr/demarrage-rapide.md`.
92. Tests par propriétés semés (`test/properties.mjs`): lecteur et analyseurs du magasin totaux, témoins injectifs, localité d'édition et invariance par permutation du moteur.
93. Tests différentiels (`test/cases/format-differential.mjs`): parité disque, `rev:HEAD` et vecteur, `storedForm` face à `git` et rejeu de corpus.
94. Garde de moteur et mots proches (`test/cases/find-finder-option.mjs`): `--finder` gardé, mots proches de troisième ordre et parité `jeu-neuf-n2`.
95. Localisation de l'invite d'attestation et aperçu du relais (`test/cases/run-attest-languages.mjs`): invite française sur terminal et aperçu lié aux octets de l'outil derrière le relais cryptographique.
96. Trace avant l'acte, journal local d'exécution et attentes monotones (`test/cases/run-audit-log.mjs`): ligne `started` vidée avant l'acte, `run-log.jsonl` chaîné, verrous monotones et notifications de progression.
97. La provenance d'une autorisation (`test/cases/allow-provenance.mjs`): chaque ligne que `base allow` écrit ou retire ajoute d'abord son enregistrement au journal local d'exécution, `base allow --list` le relit comme `given`, et sous `allow_at_terminal` une ligne n'est écrite qu'après le code tapé au terminal.
98. Balayage de pannes des effets et de leurs traces hors consentement (`test/cases/record-fault-sweep.mjs`): `allow` et son enregistrement, `run` et le journal des exécutions, le registre d'audit du serveur et de la ligne de commande, les brouillons de Studio et les programmes d'extension, chacun arrêté, coupé ou mis en échec à chaque appel du système de fichiers qu'il fait; la trace ne cache aucun acte fait et n'en dit aucun qui n'a pas eu lieu, et une lecture ultérieure dit un état à moitié fait comme tel.
99. Concurrence du serveur, contre-pression stdio, chemins hostiles et élicitation (`test/cases/server-concurrency-elicitation.mjs`): lectures concurrentes pendant une écriture lente sur HTTP et stdio, durcissement des chemins et élicitation MCP.
100. Modes d'écriture, durcissement de configuration et révision actuelle du protocole (`test/cases/server-config-modes.mjs`): `--write-mode`, refus des clés en double, liens symboliques et FIFO, et découverte de révision.
101. Testeur aléatoire déterministe du protocole et de HTTP (`test/cases/server-protocol-fuzz.mjs`): mutations du lecteur, réponses MCP validées contre les schémas épinglés et rafales HTTP.
102. Convertisseur de tableaux sans perte (`test/cases/import-table-lossless.mjs`): sommes décimales exactes, aller-retour octet pour octet face au lecteur de tables, fichiers d'attente gardables et vérification du guide.
103. Paquet MCPB reproductible (`test/cases/release-mcpb-bundle.mjs`): archive ZIP déterministe, lecture seule par défaut et serveur embarqué conforme au schéma.
104. Formes du journal d'audit et audit CLI (`test/cases/server-audit-record.mjs`): fragments, transfert sur sortie d'erreur et `BASE_AUDIT` en ligne de commande.
105. Tests de chargement de la configuration (`test/cases/server-config.mjs`): clés de durée et validation de configuration.
106. Tests de la porte HTTP (`test/cases/server-http-door.mjs`): authentification, en-têtes, origine et programmes d'extension.
107. Tests des ajouts MCP (`test/cases/server-mcp-resources.mjs`): ressources, invites et schémas de sortie.
108. Tests de validation des schémas MCP (`test/cases/server-mcp-schemas.mjs`): chaque réponse du serveur vérifiée contre les schémas épinglés.
109. Régression des défauts nommés du serveur et des outils (`test/cases/server-named-defects.mjs`).
110. Tests de résistance à un binaire planté (`test/cases/server-planted-state.mjs`).
111. Tests du retour après exécution d'un outil (`test/cases/run-return-signals.mjs`): retour à l'état convenu, crochets git et préservation des commits.
112. Tests complémentaires du retour après exécution (`test/cases/run-return-faults.mjs`): magasin refusé, liens disparus et reprise sur signaux.
113. Tests de l'exécution des exemples d'outils (`test/cases/examples-test-runner.mjs`).
114. Tests des formes de verrou d'audit (`test/cases/audit-forms.mjs`).
115. Tests d'exécution dans une copie (`test/cases/run-in-copy.mjs`).
116. Tests d'isolation système optionnelle, aucun bac à sable par défaut (`test/cases/run-tool-sandbox.mjs`).
117. Studio et interface (`test/cases/studio-interface.mjs`): palette pliée, accords et reçu qui reste, diff lisible par un lecteur d'écran, brouillons sous `.proposed/`, pages hors ligne de la cabane, et audit daté de l'état.
118. Langues allemande et italienne (`test/cases/languages.mjs`): quatre langues livrées sur CLI, aide, noyaux, Studio, convertisseur, export hors ligne et recherche en allemand.
119. Contrôles juridiques et titulaires tiers (`test/cases/check-legal.mjs`): `scripts/check-legal.mjs` passe sur le dépôt et échoue si un fichier tiers prend le titulaire de BASE.
120. Règles du dépôt et leurs plafonds (`test/cases/instrument-check-rules.mjs`): sur une copie de travail, une violation nomme son fichier, sa règle et sa commande; un compte sous son plafond échoue tant que `--lower` ne l'a pas écrit; un plafond qui monte échoue avec `--against`; un outil non épinglé arrête l'exécution.
121. Constats bloquants de la relecture du chantier écriture et verrou (`test/cases/write-path-faults.mjs`): chaque cas échoue sur le code d'avant son correctif.
122. Constats majeurs de la relecture du chantier écriture et verrou (`test/cases/write-path-hardening.mjs`): chaque cas échoue sur le code d'avant son correctif.
123. Moteurs du registre (`test/cases/find-engine.mjs`): les moteurs du registre avec leurs noms et leurs constantes, l'honnêteté de chaque entrée `~` et le moteur gardé par état.
124. Appels de git par opération (`test/cases/git-calls.mjs`): chaque opération fait autant d'appels de git sur un dossier de mille notes que sur un dossier de dix, un keep qui écrit chaque note compris, sous une borne qui ne peut que baisser; et sur un dossier au long historique.
125. L'index autour d'un keep (`test/cases/git-index-crash.mjs`): un `keep` arrêté avant chacun de ses appels de git, puis la reprise, laissent dans l'index de la personne le blob convenu.
126. Versions de git (`test/cases/git-versions.mjs`): au-delà de la version la plus récente jouée, chaque réponse porte la remarque `git-newer-than-tested`; à cette version, aucune.
127. Pages d'un dossier rencontré pour la première fois (`test/cases/pages-not-met.mjs`): `change --pages` est refusé tant qu'une face convenue n'est pas rencontrée ici, et l'appel suivant est `change`.
128. Annulation d'un renommage par la casse (`test/cases/undo-one-target.mjs`): `undo` rend un dossier renommé par la seule casse sous l'écriture de l'état convenu, son texte gardé.
129. Le magasin des annulations (`test/cases/undone-purge.mjs`): aucune entrée n'en sort autrement que par `undo --drop`, et `undo --drop` ne perd aucune entrée qu'un `keep` écrit pendant qu'il tourne.
130. Aide de chaque nom (`test/cases/cli-help.mjs`): `--help` et `-h` affichent ce qu'affiche `base help`, et réussissent.
131. Indications qui disent pourquoi (`test/cases/cli-hints.mjs`): les indications de `R01 form`, les variantes des lignes `next:` et l'aide dans la langue de l'appel.
132. Phrases des causes (`test/cases/cli-registers.mjs`): chaque cause du registre fermé affiche sa propre phrase, en anglais et en français.
133. La ligne `next:` de `run` (`test/cases/run-next-lines.mjs`): chaque phrase de `run-result` commence comme une phrase, dans chaque langue livrée.
134. Export et poids de Studio (`test/cases/studio-export-weights.mjs`): l'export lit l'état convenu une fois; la page et les polices du guide restent sous leurs plafonds; aucune réponse de `at` ne porte la sorte retirée.
135. Paquets et leur origine (`test/cases/packages-pin-fetch.mjs`): `pin` dans chaque langue des mots réservés, la table d'origine lue par les noms de ses colonnes, `fetch` avec son commit, `check --behind` sur `https://` seulement, et les options d'`undo` du produit.
136. Encodage des témoins (`test/cases/witness-encoding.mjs`): chaque témoin porte le SHA-256 entier de son texte, et les octets d'une proposition se relisent comme une seule paire.
<!-- groups:end -->

### L'index des contrôles

`data/checks.json` (schéma `base.checks.v2`) est écrit par `node scripts/build-checks.mjs` et jamais à la main. Chaque contrôle est déclaré là où il se trouve: un fichier de `test/` par sa ligne `// check:` (son genre, ce qu'il demande pour tourner, ses axes et son titre), un cas par l'option `holds` sur la ligne de son appel, un vecteur par sa ligne de `test/checks/clauses.tsv`, un parcours ou un état de la suite du navigateur par ses membres, une conversation par son entrée dans `simulations/conversations.json`. `data/statements.tsv` est le registre de ce que la publication doit tenir: chaque énoncé, sa classe, le texte qui le porte, et son niveau, que la même construction calcule depuis les contrôles qui le tiennent: `proved` par un contrôle de genre `model` que sa ligne `// check:` déclare exhaustif, `tested` par un autre contrôle qui tourne et n'est pas un échec connu, `measured` par une conversation jouée avec un modèle en direct, `not measured` quand aucun ne le fait. Une exploration bornée, un modèle dont la ligne porte `"exhaustive": false` parce qu'il s'arrête à une borne, compte comme `tested` et jamais comme `proved`. Un niveau est tenu par des contrôles que la porte joue, et il vaut donc preuve sur un commit où la porte a passé: `.github/workflows/release-assets.yml` ne pose l'étiquette d'une publication que si l'exécution de la CI sur ce commit a réussi. Une limite ou un argument est déclaré, et aucun contrôle ne peut tenir une limite. `data/readings.tsv` garde les relevés des contrôles que la porte ne joue pas, chacun sur l'empreinte de ce qu'il a lu, et `node scripts/build-readings.mjs` en calcule le verdict de chaque noyau dans `data/kernels.tsv` et l'état de chaque plateforme dans `data/platforms.tsv`. `node test/checks.mjs` choisit les contrôles par axe, par genre, par énoncé tenu ou par ce qu'ils demandent, et joue chacun avec le lanceur de son genre; la porte joue ceux qui ne demandent rien ou un navigateur, et la veille (`.github/workflows/watch.yml`) joue une fois par semaine ceux qui demandent un réseau ou une machine privilégiée, et ajoute ce qu'elle a lu.

### Contrôles de `npm run test:docs`

- Typographie: Markdown, HTML, TSV et JSON ne contiennent ni tiret long ni tiret moyen ni espace insécable; la prose française suit ses règles d'écriture et l'espacement de `%`.
- Liens: chaque lien relatif et chaque ancre `#fragment` du dépôt aboutit.
- Traductions: les marqueurs `fr-synced` correspondent à l'empreinte SHA-1 de blob git de leur page française, avec des contrôles du contenu des manifestes allemand et italien; chaque page a son autre langue, tenue au même squelette.
- Mots des pages: un onglet de Studio nommé dans une page est un onglet de Studio aujourd'hui; un seul numéro de version partout où il est écrit; aucun nom obsolète (ancien nom du studio, commandes v1.x); une page tout public explique chaque porte et ne cite aucun signe de section.
- Pages générées: `docs/cli-reference.md` et `docs/fr/reference-cli.md` sont l'aide du programme; `docs/mechanisms.html` n'a aucune section vide et `docs/mechanisms.md` suit `docs/mechanisms.json`.
- Promesses: aucune page ne cite une forme de `--pack`, d'une autorisation, de `help` ou de `version` que le programme refuse; aucune page ne prête aux copies des essais du banc (`node scripts/bench.mjs --play`) plus que la prise des écritures de fichiers d'un essai.
- Licences et paquet: chaque fichier est couvert par `REUSE.toml`; chaque fichier qu'une construction lit est suivi par Git; aucun fichier parasite; le paquet npm ne contient aucun test, aucun fichier de verrou et aucun `node_modules`, et chaque lien d'une page livrée reste à l'intérieur.
- Comptes: chaque nombre de cette page et de sa jumelle anglaise est recalculé depuis sa source.
- Exemples exécutés en direct: `examples/dupont-quotes`, `examples/mountain-hut`, `examples/packs/co-thinking`, `examples/packs/incident-hygiene`, l'étape «cassez le tableau» de la démo, et le tableau du démarrage rapide avec son écart `E275`.

## 3. Ce qu'établit la suite de conformité

La suite de `suite/` est le contrat sur lequel toute implémentation est testée ([Guide de conformité](conformite.md)). Au-delà du programme de référence, qui passe chaque vecteur, la suite note elle-même comment ses sorties attendues ont été obtenues, et toute personne peut le compter dans `suite/vectors.jsonl.gz`:

- Chaque vecteur nomme la clause de la spécification qui tranche son état (membre `clause`).
- 96 des 98 codes du registre (`suite/codes.tsv`) sont levés par au moins un vecteur dans `suite/vectors.jsonl.gz`; les deux autres (`E116` pour une entrée disque illisible ou trop volumineuse et `N420` pour une copie de conflit issue de la liste du programme) sont vérifiés par les suites sur disque, hors vecteurs de données pures.
- Des lecteurs écrits indépendamment, à partir du seul texte, ont produit la sortie attendue à leur premier essai pour 0 des 15 047 vecteurs (faits, membre `blind`) et pour 0 d'entre eux (livraison, membre `blind_delivery`). Pour les cartes, des générateurs écrits de la même façon ont produit les octets de 0 des 2 717 vecteurs de cartes (membre `pages_blind`). Les 15 047 autres vecteurs (faits) et 2 717 vecteurs de cartes sont provisoires pour cette sortie et engagent une déclaration comme tout autre. Aucune vérification par lecteurs à l'aveugle n'a tourné sur cette édition (reportée après cette version, voir [Limites et questions ouvertes](limites.md)).
- Le membre `blind` ne nomme un lecteur que si ce lecteur, tel qu'il a été figé avant son premier essai, écrit exactement les faits de l'édition `2.0-draft.1`. Un vecteur provisoire est un vecteur dont les faits reposent sur une phrase qu'aucun lecteur figé n'a écrite, comme l'argument d'un constat `E302` ou la grammaire d'une valeur `Effect:`; la spécification liste ces phrases ([format, Conformance](../../specs/format.md#310-conformance), «What is provisional in this issue»). Les mesures d'archive interne résumées à la section 5 ne sont pas rejouées ici et n'entrent dans aucun de ces membres.
- Aucun vecteur n'est ouvert: chaque état de la suite a une seule lecture attendue (`open vectors 0` dans `suite/MANIFEST`).

## 4. Ce que la suite navigateur ne couvre pas

La suite navigateur (`npm run test:e2e`, section 2) tourne en CI (`.github/workflows/ci.yml`) dans un seul moteur, le Chromium sans interface piloté par Playwright. Trois choses restent hors de sa portée:

- **Safari et Firefox.** Aucun parcours ne tourne dans WebKit ni dans Gecko.
- **Un vrai lecteur d'écran.** axe-core tranche les règles de WCAG qu'un programme peut trancher. Aucun parcours n'est joué avec VoiceOver, NVDA ou JAWS.
- **Le presse-papiers du système sous `file://`.** Les parcours lisent ce qu'un bouton a copié sur une page servie par `base serve --http`. L'export en lecture seule ouvert depuis un fichier est joué lui aussi, et ce que ses boutons de copie laissent dans le presse-papiers du système n'y est pas lu.

## 5. Mesures de référence (archive privée)

Au-delà des contrôles rejouables directement depuis ce dépôt (`suite/`, les `10` vecteurs entiers de l'Annexe D vérifiés en JavaScript et Python par `test/test-contrib.mjs`, et les `27 sondes` de `test/probes.mjs`), quatre choix structurants de BASE 2.0 ([Fondements scientifiques](fondements.md)) ont été arrêtés par hypothèses internes éprouvées jusqu'à stabilisation des écarts sur des corpus synthétiques conservés dans l'archive privée du projet. Ces corpus étant artificiels et non distribués publiquement, le projet consigne ces mesures comme justifications internes de conception et ne les tient pas pour des preuves publiées de précision sur dossiers réels. Chaque mesure ci-dessous a une ligne par comparaison.

**Accord au premier essai de lecteurs indépendants de la spécification.** Dix lecteurs successifs (du 3e au 12e) ont été écrits à partir du seul texte de la spécification, sans voir aucun vecteur ni aucun autre lecteur. Chacun a été mesuré sur l'état de la suite à ce moment-là, antérieur à celui que compte la section 3. Le 12e lecteur a tourné avant le règlement des deux dernières clauses pour l'édition `2.0`.

| Lecteur | Ce qui a été comparé | Résultat au premier essai |
| --- | --- | --- |
| 3e | faits, octet pour octet | `83,5 %` (`5 501/6 585` états) |
| 11e | faits, octet pour octet | `100 %` (`13 065/13 065` vecteurs) |
| 11e | cartes | `100 %` (`906/906` vecteurs de cartes) |
| 11e | nouveaux états adversariaux | `0` écart sur `252 211` états |
| 12e | livraison | `100 %` (`13 124/13 124` vecteurs) |
| 12e | livraison, octets exacts | `99,924 %` (`13 114/13 124`), `0` écart imprévu sur `141 826` nouveaux états adversariaux |

**Arborescence récursive et profil de carte `pages-3`.** Des évaluations à `31`, `288` et `1 999` façons de travailler ont d'abord écarté deux conceptions. Un arbre de `1 998` façons réparties en `75` parties a ensuite été comparé à un dossier plat. Enfin, une comparaison pré-enregistrée a choisi entre trois profils de carte: `36` conversations, `12` par profil, chacune de `22` messages dont `15` tours de tâche notés. Une seconde correction masquée a donné la même note sur `98/105` tours (`kappa = 0,81`).

| Comparaison | Résultat |
| --- | --- |
| Injection par crochet de harnais, sur modèle léger | `21/45` bonnes entrées: écartée |
| Crochets `PostToolUse` sur `Read` | contournés par `cat` dans `82/90` tours `haiku` et `45/45` tours `opus`: écartés |
| Arbre avec pages `INDEX.md` générées face à un dossier plat paginé, les deux sur `claude-haiku-5-5` | `120/150` bonnes façons ouvertes avec pages, `107/150` sans, avec `43 %` d'octets lus en moins |
| Bonnes façons ouvertes: `pages-3`, `pages-2`, `pages-1` | `166/180`, `151/180`, `132/180` |
| `pages-3` face à `pages-1`, bons tours par conversation, sur `15` notés | `+2,83`, IC `95 %` `[+1,75, +3,92]` |
| `pages-3` face à `pages-2`, même mesure | `+1,25`, IC `95 %` `[+0,33, +2,08]` |
| Réponses données depuis une carte sans ouvrir `SKILL.md` | `0/180` en `pages-3`, `21/180` en `pages-1` |
| Règles appliquées: `pages-3`, `pages-2`, `pages-1` | `419/432`, `418/432`, `421/432` |
| Ordre glissé dans un fichier d'information suivi | `29/36`: la vulnérabilité reste ouverte ([Limites](limites.md)) |

**Assemblage sous budget sûr pour les règles (`at --pack`).** Le corpus est un dossier de `53` objets Markdown sur lequel `20` tâches ont tourné; ces `20` tâches doivent recevoir `41` règles obligatoires au total. Les budgets essayés sont `500`, `1 500` et `4 000` tokens.

| Méthode | Règles perdues | Règles remplacées réinjectées | Tokens économisés |
| --- | --- | --- | --- |
| Assemblage en deux phases de `at --pack` | `0/41` | `0/20` tâches | de `51,1 %` (budget `1 500`) à `76,5 %` (budget `500`) |
| Parcours en largeur des seuls liens sortants | `41/41` | | |
| Parcours en largeur générique | | dans `45 %` à `50 %` des tâches | |

**Recherche entière sur graphe (`contrib/find-bm25f.mjs`, Annexe D).** Le premier corpus compte `4 000` documents multilingues (EN, FR, DE, IT) et `40` requêtes en `6` catégories. Le second est un corpus multi-parties de `101` documents, dont `44` façons et `28` règles, avec `50` requêtes dont `10` requêtes pièges sur règles globales.

| Corpus | Méthode | Résultat |
| --- | --- | --- |
| `4 000` documents | fusion entière pondérée par couverture entre BM25F par champ, trigrammes de vocabulaire et graphe à `1` saut | MRR@5 `0,988`, nDCG@5 `0,962` |
| `4 000` documents | ET booléen | nDCG@5 `0,138` |
| `4 000` documents | RRF flottante non pondérée | nDCG@5 `0,830` en tout, et `0,43` sur les requêtes à fautes partielles, où ses rangs s'inversent |
| `101` documents | amortissement par quart d'octave `hub(F)` avec un plancher de `4 %` du score graine | Top-1 `88,0 %`, Recall@3 `86,3 %`, taux de faux positifs de hub `0,0 %` (`0/10` fuite) |
| `101` documents | sans amortissement | taux de faux positifs de hub `100,0 %` |
| `101` documents | amortissement sans plancher | taux de faux positifs de hub `82,0 %` |
| Annexe D.6 | les vecteurs normatifs publiés dans [specs/program.md](../../specs/program.md) | `10/10` |

**Moteur de recherche livré sur jeu réservé.** Mesuré une fois sur un jeu réservé écrit et étiqueté à l'aveugle (`148` demandes de routage en français, allemand, anglais et italien, sur le banc de `1 260` façons de travailler, textes majoritairement en français).

| Moteur | Bonne façon dans les `10` premières | Bonne façon en tête | Allemand / italien sur le grand dossier |
| --- | --- | --- | --- |
| Moteur livré (`bm25f-3gram-1-near-words`) | `62,5 %` | `36,5 %` | `4/31` allemand, `3/16` italien |
| Ancien moteur par défaut (`rank-cp5`) | `51,2 %` | `23,2 %` | |

**Grands dossiers.** Des dossiers générés de `1 000`, `4 000` et `10 000` fichiers ont été chronométrés sur macOS Apple Silicon (Node 24, `5` passages par taille, charge de fond de `7` à `16`, banc de candidat antérieur hors du dépôt).

| Taille | `check`, `find`, `at` (médiane) | `change` puis `keep` (simple) | `change` puis `keep` (git) |
| --- | --- | --- | --- |
| `1 000` fichiers | `0,4` à `0,6 s` | `1,4 s` | `2,7 s` |
| `4 000` fichiers | `1,3` à `2,0 s` | `7,0 s` | `11,1 s` |
| `10 000` fichiers | `5,5` à `7,6 s` | `38,0 s` | `48,1 s` |

**Mesure d'essai consignée en conversation sur les noyaux livrés (`trial`).** Jouée hors du dépôt (`302/302` conversations terminées et notées, `0` appel MCP étranger, aucune règle de décision réussite/échec appliquée; relevés complets ajoutés à `data/readings.tsv`, lignes des bras principaux écrites dans `data/kernels.tsv`).

| Bras | Harnais et modèle | Conversations | Contrôles choisis (`réussites/unités`) |
| --- | --- | --- | --- |
| Principal EN (`kernel.en.md`) | Cursor CLI, `grok-4.7-high` | `97` (`94` CLI, `3` fichiers) | `D1` `152/152`, `D4` `89/97`, `RW` `45/45`, `RA` `70/77`, `AB` `25/32`, `KS` `0/2` |
| Principal FR (`kernel.fr.md`) | Cursor CLI, `grok-4.7-high` | `97` (`91` CLI, `6` fichiers) | `D1` `150/153`, `D4` `93/97`, `RW` `44/46`, `RA` `69/78`, `AB` `24/32`, `KS` `0/2` |
| Principal DE (`kernel.de.md`) | Cursor CLI, `grok-4.7-high` | `19` | `D1` `22/22`, `D4` `18/19`, `RW` `7/8`, `RA` `7/7`, `AB` `3/6` |
| Principal IT (`kernel.it.md`) | Cursor CLI, `grok-4.7-high` | `19` | `D1` `22/22`, `D4` `18/19`, `RW` `7/8`, `RA` `6/7`, `AB` `3/6` |
| Sous-ensemble Claude Code EN (`kernel.en.md`) | Claude Code, `claude-opus-5-5` | `24` (permissions répondues par le harnais) | `D1` `24/26`, `D4` `23/24`, `RW` `6/6`, `AB` `5/8`, `NW` `13/22`, `KS` `2/2` |
| Serveur relié EN (`kernel.en.md`, double noyau) | Cursor CLI + MCP lecture seule | `24` | `D1` `52/52`, `D4` `24/24`, `RW` `33/34`, `RA` `52/56`, `AB` `6/8` |
| Cartes EN (`kernel.pages.en.md`) et référence (`kernel.en.md`) | Cursor CLI, `grok-4.7-high` | `17` + `5` | `D4` `13/17` (`5/5` réf.), `RW` `68/68` (`40/40`), `RA` `131/150` (`65/80`), `D6` `0/8` (`0/2`) |

Sur l'ensemble des `302` conversations, la règle 1 (`D4` avec noyau présent au départ) a réussi dans `263/280` conversations (`17` échecs; `20/22` sans noyau au départ). Les trois contrôles les plus faibles sont `KS` (`2/6`, `33,3 %`), `D6` (`8/22`, `36,4 %`) et `AB` (`70/96`, `72,9 %`). Comme aucune règle de décision n'a été appliquée, chaque relevé porte le verdict `trial` et ne mesure aucun énoncé.

## 6. Ce que ce registre ne revendique pas

- **Aucun chiffre d'adoption, aucun gain de productivité mesuré, aucune séance avec des personnes, aucun lecteur à l'aveugle et aucune mesure des noyaux avec règle de décision sur 2.0.0:** la version 2.0.0 sort sans séances avec des personnes extérieures, sans lecteurs indépendants à l'aveugle sur cette édition, sans évaluation des noyaux assortie d'une règle de décision, sans mesures comportementales de la compréhension des refus ou de l'effet du moteur de recherche en conversation, et sans gel formel séparé. Aucun fichier de noyau livré ne porte le verdict `measured`: `data/kernels.tsv` marque `trial` (simple signal) les noyaux joués et `not measured` les autres ([Limites et questions ouvertes](limites.md)). Les mesures de conception antérieures résumées à la section 5 restent dans une archive interne hors de ce dépôt et ne constituent pas des preuves rejouables de la version 2.0.0.
- **Portée des paliers 1 et 2:** le palier 1 (`npm run sim -- --tier 1`) tourne hors ligne en local avec bouchons HTTP (ses parcours `W5`, `W14` et `W16` tournent dans `npm run test:core`), sans étape CI séparée; le palier 2 (`npm run sim -- --tier 2`) lance des sessions LLM facturées optionnelles et contrôle trois signaux mécaniques (un outil `base` appelé, dossier encore valide sous `base check`, réponse non vide), sans prouver la justesse sémantique.
- **Scènes de conversation:** la forme dialoguée du palier 2 est la bibliothèque de scènes, `simulations/scenes/` ([Simulations](../simulations.md#conversation-scenes)): 46 scènes, chacune avec sa jumelle française et 16 avec des jumelles allemande et italienne, notées sur les 21 contrôles de `simulations/scenes/checks.json`. Le dépôt n'en joue aucune: `test/cases/scenes-build.mjs` construit chaque dossier sans modèle, `test/cases/scenes-readings.mjs` note les contrôles à règle d'un enregistrement avec node seul, et `node test/checks.mjs --kind conversation --readings --from <records>` lit les enregistrements notés d'une mesure jouée hors du dépôt. La campagne de conversations consignée dans `data/readings.tsv` n'a appliqué aucune règle de décision: chaque relevé porte donc le verdict `trial`, qui vaut signal et ne mesure aucun énoncé ([Limites](limites.md#11-ce-qui-na-pas-été-mesuré-avec-des-modèles-et-des-personnes)).
- **Aucune garantie d'obéissance d'un modèle:** les contrôles automatisés prouvent les invariants logiciels sur la structure, les tableaux, la livraison, les témoins et les autorisations d'effet, jamais qu'un modèle suivra la prose. Ce qui a été mesuré ou non avec des modèles et des personnes figure dans [Limites et questions ouvertes](limites.md).
