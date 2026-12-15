# Consigne: écrire des questions de fait sur un dossier

Le dossier `dossier/` contient les notes Markdown d'une organisation inventée. Tu écris 40 questions de fait
qu'une personne de l'équipe, un·e bénévole ou un·e client·e poserait, avec l'endroit où se trouve la réponse.

## Ce que tu lis

Uniquement les fichiers `.md` sous `dossier/`. Rien d'autre sur le disque.

## Les questions

- Chaque question a sa réponse dans UNE section `##` d'UN fichier (un fait précis: montant, délai, règle, exception).
- Écris comme une personne qui ne connaît ni le jargon de la maison ni les titres des fichiers: elle décrit sa
  situation avec ses mots. N'emploie pas les mots du titre de la section ni les abréviations internes; évite de
  reprendre les mots exacts du passage quand un mot ordinaire existe.
- Varie: 16 questions rédigées, 10 courtes (trois à six mots), 8 orales ou avec fautes, 6 qui portent sur une
  exception ou un cas voisin (deux fichiers se ressemblent, un seul répond).
- Couvre au moins 24 fichiers différents.

## Ta sortie

Le fichier `cas.jsonl` à côté de `dossier/` (pas dedans), une ligne par question:
`{"id": "q01", "question": "…", "attendu": {"chemin": "<chemin relatif à dossier/>", "section": "<texte exact du titre ## de la section>"}}`

Ton message final se limite à: «N questions écrites».
