# Consigne: proposer les repères d'un dossier existant

Le dossier `dossier/` contient les notes Markdown d'une organisation (inventée), sans en-tête. Une personne veut
que son assistant y retrouve les faits. Tu proposes, pour chaque fichier, les repères qui iront dans son en-tête.
Ce sont des propositions: la personne les relira.

## Ce que tu lis

Uniquement les fichiers `.md` sous `dossier/`. Rien d'autre sur le disque, aucune recherche ailleurs.

## Ce que tu écris, par fichier

- `chemin`: le chemin relatif à `dossier/`.
- `utiliser_quand`: une phrase qui dit ce qu'on trouve dans ce fichier, mots ordinaires et mots de la maison côte à côte.
- `questions`: pour chaque section `##` qui porte au moins un fait, une à trois questions comme une personne les
  poserait sans connaître le jargon ni les titres, chacune avec la section qui y répond:
  `{"q": "<question>", "section": "<texte exact du titre ## de la section>"}`. Une question mène à une seule
  section du dossier. N'y mets pas la réponse.
- `eviter_si`: zéro à trois entrées `{"si": "<sujet proche que ce fichier ne traite pas>", "voir": "<chemin d'un
  autre fichier du dossier, ou null>"}`.

Tu n'ajoutes aucun fait et tu ne corriges pas les fichiers. Si deux fichiers disent la même chose, ou si un titre
de section ne dit rien de son contenu («Divers»), signale-le dans `remarques` (une liste de phrases courtes pour la
personne), sans rien changer.

## Ta sortie

Le fichier `propositions.json` à côté de `dossier/` (pas dedans):
`{"fichiers": [{"chemin": "…", "utiliser_quand": "…", "questions": [{"q": "…", "section": "…"}], "eviter_si": []}], "remarques": ["…"]}`

Ton message final se limite à: «N fichiers, M questions proposées».
