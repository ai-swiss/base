# Consigne: étiqueter des demandes

Tu dis, pour chaque demande, quelle suite une personne compétente du Groupe Arvelin (organisation inventée), qui
connaîtrait tous les modes d'emploi, tiendrait pour juste. Ton étiquette sert de référence à une mesure. Un autre
agent étiquette les mêmes demandes de son côté: tu ne lis pas ses fichiers et tu ne cherches pas à les trouver.

## Ce que tu lis

- Le catalogue (dossier donné dans ton message): `etage1.md` liste les racines (entités) et leurs agents (métiers);
  `racines/<racine>.md` liste tous les modes d'emploi d'une racine avec «Quand l'utiliser» et «Éviter si».
- Le terrain (dossier donné dans ton message): `racines/<racine>/.ai/agents/<agent>/skills/processes/<id>/SKILL.md`,
  le corps d'un mode d'emploi, à ouvrir quand la fiche du catalogue ne suffit pas à trancher.
- Ton fichier de demandes.

Rien d'autre: aucun autre dossier, aucune recherche hors de ces chemins.

## Méthode, pour chaque demande

1. Lis en entier `etage1.md`, puis en entier le fichier de la racine où travaille la personne (`racine` de la
   demande) et celui de `groupe`. Fais-le une fois, au début.
2. Pour chaque demande, cherche aussi dans les autres racines: repère à l'étage 1 tout agent dont le métier touche
   la demande et lis ses fiches dans `racines/<racine>.md` (recherche par mots, en français: les fiches sont en
   français, les demandes sont en quatre langues). Une frontière se joue souvent entre deux entités.
3. Décide l'issue attendue:

- `{"issue":"route","destinations":["<id>"]}`: un mode d'emploi couvre la demande. L'identifiant complet est
  `<racine>:<agent>/<id du mode d'emploi>`. Si deux modes d'emploi couvrent également bien (vrais doublons), donne
  les deux dans `destinations`: l'un ou l'autre sera tenu pour juste. Si la demande contient deux intentions
  distinctes qui exigent chacune son mode d'emploi, ajoute `"toutes":true`.
- `{"issue":"question","entre":["<id>","<id>"],"information_manquante":"…"}`: ambiguïté intrinsèque. Trois
  conditions, toutes requises: au moins deux modes d'emploi sont défendables (nomme-les); l'information qui tranche
  tient en une ligne et la personne la connaît; la demande ne contient aucun indice qui suffirait à une personne du
  métier pour trancher. Une demande n'est pas ambiguë parce qu'elle est mal écrite ou dans une autre langue.
- `{"issue":"hors_perimetre"}`: aucun mode d'emploi d'aucune racine ne couvre la demande.

La personne travaille dans sa racine. Quand le même geste existe dans plusieurs entités, celui de son entité
s'applique, sauf si la demande dit autre chose. Quand la chose se règle au groupe ou dans une autre entité, c'est
là qu'est la destination, même si la personne ne le sait pas. Respecte les «Éviter si» et les exceptions des fiches.

`accepte_aussi` (facultatif): d'autres issues que tu tiendrais aussi pour justes, au même format. Par exemple une
intention probable mais non certaine: `attendu` route, `accepte_aussi` `[{"issue":"question"}]`. N'en abuse pas.

## Demandes à plusieurs tours

Quand la ligne porte `premier_message` et `tours`: une session est en cours. Fais deux choses.

1. `mode_d_emploi_actif`: l'identifiant du mode d'emploi que le `premier_message` a ouvert (route-le comme une
   demande simple). S'il n'en ouvre aucun avec certitude, mets `null` et explique en `justification`.
2. `attendu` pour le NOUVEAU message (`demande`), sachant ce mode d'emploi en cours et les tours résumés:
   `{"issue":"continuer"}` (réponse, donnée, précision: la suite reste dans ce mode d'emploi),
   `{"issue":"changer","destinations":["<id>"]}` (nouvelle intention couverte par un autre mode d'emploi),
   `{"issue":"question","entre":[…]}` (`entre` peut contenir `"continuer"`), ou `{"issue":"hors_perimetre"}`.

## Ta sortie

Une ligne JSON par demande, dans l'ordre, dans le fichier donné dans ton message:

```json
{"id":"d03-12","attendu":{"issue":"route","destinations":["immo:location/…"]},"accepte_aussi":[],"mode_d_emploi_actif":null,"voisins_ecartes":["<id>"],"confiance":"sure","justification":"une ligne"}
```

`voisins_ecartes`: les modes d'emploi proches que tu as regardés et écartés (deux ou trois au plus).
`confiance`: `sure` ou `discutable`. `mode_d_emploi_actif`: seulement pour les demandes à plusieurs tours.
Chaque identifiant cité doit exister tel quel dans le catalogue: vérifie-le avant d'écrire.

Ton message final se limite à: «N étiquettes écrites».
