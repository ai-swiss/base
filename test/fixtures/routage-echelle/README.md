# Banc de routage à grande échelle

Terrain et banc rejouables pour mesurer un lecteur de routage (`routing.reader`) sur un grand référentiel.
Tout est inventé: le Groupe Arvelin, ses six entités, ses 60 métiers et ses 1 260 modes d'emploi n'existent pas.

## Ce que contient ce dossier

| Chemin | Contenu |
|---|---|
| `terrain/metiers.md` | La description des entités et des métiers. Seul texte montré à qui écrit les fiches et à qui écrit les demandes. |
| `terrain/fiches/<racine>/<métier>.json` | Les modes d'emploi, 21 par métier, écrits par douze agents qui ne voyaient pas les demandes. |
| `terrain/profils.json` | Le profil de qualité imposé à chaque métier: soigné, moyen ou pauvre. |
| `terrain/racines.json` | Une ligne de description par racine, pour l'essai à trois étages seulement. |
| `cas/demandes.jsonl` | Les demandes écrites à l'aveugle, avec le type voulu par leur auteur et son intention. Jamais montré à un lecteur. |
| `cas/etiquetage-A.jsonl`, `cas/etiquetage-B.jsonl` | Les deux étiquetages indépendants. |
| `cas/cas.jsonl` | Les cas définitifs, au format de `base route-eval --cas`. |
| `consignes/` | Le texte exact donné à chaque rôle: terrain, demandes, étiquetage, arbitrage, lecteur. |
| `outils/` | Les scripts du banc (Node seul). |
| `resultats/` | Les décisions rendues par les lecteurs, les notes et le coût de chaque session. |

## Rejouer avec un autre modèle

```
B=tests/fixtures/routage-echelle ; T=<un dossier de travail hors du dépôt>
node $B/outils/construire-terrain.mjs $T/terrain                  # six racines BASE, index, validation
echo '{"id":"x","demande":"bonjour","attendu":{"issue":"hors_perimetre"}}' > $T/un-cas.jsonl
node tools/base.mjs route-eval --workspace $T/terrain/base.workspace.json \
  --reader "[\"node\",\"$B/outils/vider-carte.mjs\",\"$T/carte.json\"]" --cas $T/un-cas.jsonl   # la carte que le port donne
node $B/outils/etages.mjs $T/carte.json $T/cartes/deux-etages --mode deux-etages
node $B/outils/preparer-lots.mjs $B/cas/cas.jsonl $T/lecteurs/ma-passe --mode deux-etages --taille 20
```

Chaque ligne de `$T/lecteurs/ma-passe/lancement.tsv` est une session de modèle à lancer: elle reçoit
`CONSIGNE.md`, le dossier de carte et son fichier de demandes, et écrit ses décisions. Puis:

```
node $B/outils/noter.mjs $T/lecteurs/ma-passe --espace $T/terrain --cas $B/cas/cas.jsonl [--perimetre]
```

`noter.mjs` fait passer chaque décision par le port (`rejoueur.mjs` en commande) et par `base route-eval`:
la validation est celle de BASE. Il ajoute des intervalles exacts de Clopper-Pearson et des découpes.

Un modèle joignable par une commande se branche sans session: `outils/lecteur-deux-etages.mjs --modele '["commande"]'`
est un lecteur à deux étages pour `routing.reader` (deux appels par demande, aucun seuil).

Sans modèle: `node $B/outils/noter.mjs - --espace $T/terrain --cas $B/cas/cas.jsonl --lecteur sans-modele`.

Périmètre par racine: il ne s'applique qu'à une racine qui se déclare cloisonnée. Pour le mesurer, construire un
second terrain avec `construire-terrain.mjs $T/terrain-cloisonne --cloisonnee`, puis noter avec `--perimetre`.
Sur le terrain sans déclaration, `--perimetre` dit la racine au lecteur et ne change aucun verdict.

Lecteur en panne: `node $B/outils/mesurer-repli.mjs $T/terrain $B/cas/cas.jsonl` route chaque premier message dans
la racine de la personne, sans lecteur configuré puis avec un lecteur qui tombe en panne, et compte les routes prises.

Rejouer les décisions enregistrées (aucun modèle): `node $B/outils/noter.mjs $B/resultats/passes/S1 --espace $T/terrain --cas $B/cas/cas.jsonl`.

## Lire les notes de `resultats/notes/`

`route-eval` compte à part, depuis la 1.6.0, une réponse qui porte une destination de trop (la bonne fiche est
annoncée avec une autre). Les notes `S1.md`, `S1-perimetre.md`, `P2-racine-dite.md` et `P2-racine-dite-perimetre.md`
ont été régénérées avec cette colonne, les deux notes «périmètre» sur un terrain construit avec `--cloisonnee`.
Pour `S1`: 194 routes justes sur 208, 1 route fausse, 5 destinations de trop, 8 questions à tort; l'ancien
décompte donnait 6 routes fausses pour les mêmes décisions. Les autres notes datent de la mesure d'origine: leurs
décisions ne contiennent aucune destination de trop, et un rejeu rend les mêmes comptes.

## Les passes enregistrées

Chaque dossier de `resultats/passes/` porte une étiquette courte, reprise par le nom des notes. Son
`passe.json` dit comment la passe a été préparée; `CONSIGNE.md` est la consigne reçue par le lecteur.

| Passe | Lecteur (`--mode`) | Cas | Ce qui la distingue |
|---|---|---|---|
| `S1` | deux étages | 272, un tour | la mesure principale |
| `P2` | deux étages | 100, étiquetage en accord | la racine de la personne est dite au lecteur (`avecRacine`) |
| `C1` | deux étages | 60, étiquetage en accord | le lecteur confirme sa destination (`confirmation`) |
| `G1` | deux étages | 60, étiquetage en accord | la même passe sans confirmation, pour comparer à `C1` |
| `R1` | par racine | 60, étiquetage en accord | une carte par racine au lieu d'une carte d'espace |
| `E3` | trois étages | 20, étiquetage en accord | un étage de lecture de plus |
| `F1` | plat | 20, étiquetage en accord | la carte entière, sans étages |
| `T1` | deux étages | 76 | des demandes qui arrivent avec un mode d'emploi déjà actif |
| `U1` | deux étages | 6, un par lot | une demande par session |

Un suffixe de note dit le découpage: `-perimetre` (terrain cloisonné, noté avec `--perimetre`), `-ech…` (les
décisions de la passe notées sur l'échantillon de cas d'une autre passe, pour comparer à nombre égal: 20, 60
ou 100 cas, ou 6 pour `U1`), `-racine-dite` (racine dite au lecteur). Les notes `sans-modele*` viennent du
lecteur sans modèle, rejoué par `noter.mjs --lecteur sans-modele`.

## Séparation des rôles

Qui écrit le terrain ne voit pas les demandes. Qui écrit les demandes ne voit que `terrain/metiers.md`. Les deux
étiquetages se font sans se voir, sans le type voulu ni l'intention. Un lecteur ne reçoit que la carte et ses
demandes, sans étiquette. Refaire un terrain ou un jeu de demandes: mêmes consignes, mêmes scripts
(`assembler-demandes.mjs`, `accord.mjs`).
