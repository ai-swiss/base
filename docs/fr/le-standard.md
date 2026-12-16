---
track: reference
audience: "architecture, relecture du standard, implémentation"
role: summary
next: "docs/mechanisms.md, specs/format.md, specs/program.md"
---
# Le standard BASE 2.0 en une page

*English version: [docs/standard.md](../standard.md)*

Cette page est un résumé non normatif destiné aux personnes qui conçoivent, relisent ou implémentent un système BASE. Les spécifications faisant foi sont [specs/format.md](../../specs/format.md) et [specs/program.md](../../specs/program.md), vérifiées par la suite de conformité ([`suite/`](https://github.com/ai-swiss/base/tree/main/suite)). La suite est dans le dépôt et dans `base.zip`, l'archive du commit étiqueté qu'une publication joint à ses fichiers (voir `RELEASING.md`).

## Trois lois du format

1. **La position décide de la portée.** Un dossier contenant `AGENTS.md` est une partie; les règles écrites dans une partie atteignent toutes les façons de travailler qu'elle contient, sauf ciblage (`Applies to:`), remplacement (`May be replaced.` / `Replaces:`) ou adoption (`Adopts:`).
2. **Le lieu décide de la sorte.** Aucun en-tête YAML imposé pour les documents ordinaires: la sorte d'un texte découle du nom de son fichier et du titre sous lequel il se trouve. `AGENTS.md` est la présentation d'une partie (où `## Rules` et `## Ways of working` typent chaque titre `###`), `SKILL.md` est le fichier d'une façon de travailler (son dossier est un dossier `SKILL.md`), `examples.md` rassemble les exemples de recherche, un fichier `.md` qui commence par `<!-- BASE view ` est une carte générée (`INDEX.md` avec `pages-3`), et tout autre fichier est une information (donnée, jamais consigne).
3. **Une seule fonction pure produit tous les faits (`M`).** À partir de l'arbre exact des octets d'un dossier, le lecteur déterministe par étapes (Étape 0 retire ce que nomme `Ignore:`, Étape 1 octets/UTF-8/NFC/hygiène Unicode, Étape 2 grammaire/tableaux, Étape 3 liens/portées/paquets, Étape 4 livraison/relevés/fraîcheur) émet un flux canonique trié de lignes JSON et une empreinte SHA-256 unique.

## Huit primitives fondamentales

Tout BASE 2.0 repose sur huit primitives orthogonales (chaque entrée du [Catalogue des mécanismes (en anglais)](../mechanisms.md) est une projection, une surface ou une garantie construite sur ce socle):

1. **Lieu et sorte** (`AGENTS.md`, `SKILL.md`, information, `Ignore:`)
2. **Livraison déterministe** (imbrication, `Applies to:`, `Replaces:`, `Adopts:`)
3. **Ensemble fermé d'une tâche (`need`)** (`base at <façon de travailler>` ou `--brief` pour les seules étapes et règles, chacun avec un budget `--pack` facultatif, composition multi-tâches et inclusion à 1 saut des tableaux/passages cités par une règle livrée)
4. **Recherche structurée** (`base find` classé par le moteur livré, ou exact ET avec `--exact`, restreint par `--kind`, `--part` et `--meta`, plus module `finding` optionnel)
5. **Changement témoigné en deux phases** (`base change` aperçu, impact, `base keep <témoin>`, verrou exclusif par racine, renommage atomique sans échappement par lien symbolique)
6. **Action déclarée et effets** (`Script:` / `Connector:`, entrées `Input:` typées, une ligne `Effect:` dans l'une des formes que liste le format, refusée avant le lancement sauf autorisation qui la couvre)
7. **Tableau de décision vérifié** (`Table:`, `Ranges:`, `Decides:`, sans chevauchement et exhaustif)
8. **Empreinte épinglée** (témoins d'aperçu ou d'exécution `v3:...` et `r3:...`, paquets Git externes `Mounts:`, relevés de conformité `Record:` avec un avis de péremption de `base check`)

## Opérations

- **Opérations de lecture:** `facts`, `at`, `find`, `why`, `check` (avec `--packages` pour les paquets montés et `--behind` pour leurs origines).
- **Opérations d'action:** `change` (aperçu, ou deux états comparés avec `--from`), `keep` (écriture témoignée), `undo`, `start`, `connect`, `allow` (la ligne d'autorisation, sur le oui de la personne), `run` (exécution d'outil typée sous lignes d'autorisation), `test` (exemples d'outils et exemples de recherche); le banc d'évaluation (`node scripts/bench.mjs --play`) lance des essais sur des copies jetables du dossier, consignés dans un magasin d'exécutions adressé par contenu; les copies reçoivent les écritures de fichiers d'un essai, et ses scripts gardent vos droits et votre réseau.
- **Codes de sortie:** Le code de sortie dit si l'appel a répondu, a trouvé un dossier invalide, a été refusé ou n'a pas pu recevoir de réponse; [specs/program.md](../../specs/program.md) donne le code de chaque refus.

## Implémentation indépendante

Une équipe peut implémenter BASE 2.0 en Rust, Go, Python ou TypeScript à partir de `specs/format.md`, `specs/program.md` et de la suite de conformité normative dans `suite/` (`npm run test:conformance`). Le standard ne suppose aucune API interne propre à un harnais: des fichiers UTF-8 suffisent en Porte A (les fichiers lus tels quels par votre assistant), et un shell POSIX ou un client MCP suffit en Porte B (le programme `base`, en ligne de commande ou comme serveur MCP) et en Porte C (BASE Studio dans le navigateur) pour exécuter toutes les vérifications hors de la mécanique du harnais. Pour le modèle théorique et les choix empiriques de conception, voir [Fondements scientifiques](fondements.md), [Guide de conformité](conformite.md), [Registre de preuves](preuves.md) et [Limites](limites.md).
