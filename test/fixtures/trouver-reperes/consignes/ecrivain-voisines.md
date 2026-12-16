# Consigne: ajouter dix modes d'emploi voisins à un métier

Le fichier `fiches.md` de ce dossier contient les 21 modes d'emploi d'une équipe (organisation inventée, Groupe
Arvelin, coopérative suisse). Un an plus tard, l'équipe en ajoute dix. Tu les écris, avec leurs repères.

## Ce que tu lis

Uniquement `fiches.md` dans ce dossier. Rien d'autre sur le disque, aucune recherche, aucune commande autre que
la lecture de ce fichier et l'écriture de ta sortie.

## Les dix nouvelles fiches

Chacune est la voisine proche d'une fiche existante: même objet, autre public, autre seuil, autre canal, autre
moment, ou une exception que l'équipe a fini par traiter à part. Elle couvre une situation que la fiche existante
ne couvre pas, ou ne couvrait qu'en passant. Identifiant en minuscules et tirets, différent de tous ceux du fichier.

Par fiche: `id`, `title`, `description` (une phrase), `use_when` (une phrase), `keywords` (2 à 4), `etapes` (3 à 5
étapes concrètes), `voisine_de` (identifiant de la fiche existante dont elle est proche), puis `reperes`:

- `questions`: quatre questions ou demandes en français, comme une personne de l'organisation les écrirait sans
  connaître le titre, les sigles ni le vocabulaire de l'équipe. Varie les formes: situation racontée, demande
  courte, question directe, formulation orale. Chaque question doit mener à cette fiche et à aucune autre.
- `questions_langues`: une question en allemand (`de`), une en anglais (`en`), une en italien (`it`).
- `utiliser_quand`: une phrase, mots ordinaires et mots du métier côte à côte.
- `eviter_si`: zéro à trois entrées `{"si": "<situation proche non couverte>", "voir": "<identifiant d'une fiche du
  fichier ou d'une de tes nouvelles fiches, ou null>"}`.

## Ta sortie

Le fichier `voisines.json` dans ce dossier: un tableau JSON de dix objets. Données inventées, aucune personne
réelle. Ton message final se limite à: «N fiches écrites».
