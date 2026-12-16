# Banc «repères»: router et trouver, mesurés bras par bras

Banc rejouable de la mesure de conception sur la recherche et le routage. Il réutilise le terrain et les demandes de
`tests/fixtures/routage-echelle/` (Groupe Arvelin, inventé) sur deux racines entières, `groupe` et `banque`:
420 fiches, 95 demandes à route attendue, 15 hors périmètre, 2 questions. Tout est inventé.

Modèles: toutes les sessions de ce banc ont tourné sur `claude-opus-5-5`. Chaque dossier de `resultats/` et de
`reperes/` le dit. Le lecteur de référence de la carte à deux étages (`routage-echelle/resultats/passes/S1`) est
`claude-fable-5-2`.

## Ce que contient ce dossier

| Chemin | Contenu |
|---|---|
| `consignes/` | Le texte exact donné à chaque rôle: écrire les repères, écrire des fiches voisines, écrire une requête, lire dix candidats, lire avec un pas de plus, proposer les repères d'un dossier, écrire des questions de fait. |
| `reperes/` | Les repères de chaque fiche (questions en quatre langues, «utiliser quand», «éviter si, voir»), écrits par vingt sessions qui ne voyaient que les 21 fiches d'un métier, avec l'empreinte de la fiche. |
| `voisines/` | Cinquante fiches ajoutées à cinq métiers, avec leurs repères. |
| `amorcage/` | Un dossier de 28 fichiers Markdown sans en-tête (Coopérative des Ateliers du Seyon, inventée), les repères proposés et 39 questions de fait écrites à part. |
| `resultats/passes/` | Les décisions brutes des lecteurs, par bras, avec les candidats qu'ils ont reçus et les pas qu'ils ont faits. |
| `resultats/requetes-opus-5-5/` | La requête écrite par un modèle pour chaque demande, sans voir aucune fiche. |
| `resultats/couts.tsv`, `resultats/synthese.md` | Le coût de chaque session et le tableau des bras. |
| `resultats/sessions.md` | Deux passes de sessions qui n'ont que le dossier et son texte d'entrée généré, par les commandes de BASE (`passes/h-…`, `passes/i-…`), à côté des références du banc. |
| `outils/` | Les scripts (Node seul, aucune dépendance). |

## La cloison

Qui écrit les repères, les fiches voisines ou les requêtes ne voit aucune demande étiquetée ni aucune décision. Qui
écrit une requête ne voit aucune fiche. Qui propose les repères du dossier d'amorçage ne voit pas les questions de
fait. Un lecteur ne reçoit que sa consigne et son lot, sans étiquette. La cloison tient par des dossiers séparés hors
du dépôt et par la consigne: aucun contrôle du système ne la vérifie.

## Rejouer sans modèle

```
B=tests/fixtures/trouver-reperes/outils
node $B/mesurer-mots.mjs                                             # où la recherche place la fiche, par texte indexé
node $B/mesurer-requetes.mjs $B/../resultats/requetes-opus-5-5/requetes.jsonl
node $B/mesurer-echelle.mjs  $B/../resultats/requetes-opus-5-5/requetes.jsonl   # les mêmes demandes dans 1 260 fiches
node $B/controler.mjs                                                # chaque fiche retrouve-t-elle ses questions? (code 1 s'il y a une dispute)
node $B/controler.mjs --voisines $B/../voisines --sans-loo
node $B/mesurer-voisines.mjs $B/../voisines
node $B/mesurer-usage.mjs
node $B/amorcage.mjs --detail
node $B/noter-lecteurs.mjs $B/../resultats/passes/f-opus-5-5         # une passe, avec la règle de verdict de BASE
node $B/synthese.mjs                                                 # le tableau des bras
```

`controler.mjs` sort avec le code 1 sur ce banc: il nomme trois doublons vrais entre métiers. C'est sa mesure.

## Rejouer avec un autre modèle

```
T=<un dossier de travail hors du dépôt>
node $B/preparer-ecriture.mjs $T/ecriture groupe banque      # une session par dossier: CONSIGNE.md et fiches.md, rend reperes.json
node $B/importer-reperes.mjs $T/ecriture --vers <dossier de repères> --modele <nom>
node $B/preparer-lecteurs.mjs $T/passe --bras dix            # ou --bras boucle; --requetes <fichier> --variante corps --cartes origine pour le bras sans repères
node $B/noter-lecteurs.mjs $T/passe
```

Chaque ligne de `lancement.tsv` est une session à lancer avec `CONSIGNE.md` et le dossier de son lot. Le bras «carte à
deux étages» se prépare avec `routage-echelle/outils/preparer-lots.mjs --ids` sur la liste rendue par
`preparer-lecteurs.mjs <dossier> --bras ids`.

## Limites

Quatre-vingt-quinze routes: les bras à lecteur ne se séparent pas, sauf «demande brute puis dix candidats». Une seule
lecture par demande. Coûts mesurés en lot, socle du harnais compris. Les repères couvrent deux racines sur six.

Les listes de candidats montrées aux lecteurs (`demandes.md` de chaque lot) ne sont pas archivées: `preparer-lecteurs.mjs`
les régénère à l'identique depuis `reperes/`, `resultats/requetes-opus-5-5/` et `passe.json` (ordre fixe, recherche
déterministe). Les décisions, la clé des lots et les pas du bras «boucle» sont archivés.
