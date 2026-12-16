# Consigne: écrire les repères des modes d'emploi d'un métier

Tu écris, pour chaque mode d'emploi du fichier `fiches.md` de ce dossier, les repères qui permettront à une
personne de le retrouver avec ses propres mots. Organisation inventée (Groupe Arvelin, coopérative suisse).

## Ce que tu lis

Uniquement `fiches.md` dans ce dossier. Rien d'autre sur le disque: aucun autre dossier, aucune recherche, aucune
commande autre que la lecture de ce fichier et l'écriture de ta sortie.

## Qui cherchera

Des personnes de l'organisation, de tous les métiers, qui ne connaissent ni le titre de la fiche, ni les sigles,
ni le vocabulaire de l'équipe. Elles décrivent leur situation: ce qui leur arrive, ce qu'elles doivent faire, ce
qu'elles ont sous les yeux. Elles écrivent parfois vite, à l'oral, avec peu de mots. Langues de travail de
l'organisation: français surtout, allemand, italien, anglais.

## Ce que tu écris, par fiche

- `questions`: quatre questions ou demandes en français, comme une personne les écrirait. Varie les formes: une
  situation racontée, une demande courte, une question directe, une formulation orale. N'emploie pas le titre de la
  fiche ni un sigle que seule l'équipe connaît; emploie les mots ordinaires de la chose (ce que la personne voit,
  ce qui s'est passé). Chaque question doit mener à cette fiche et à aucune autre fiche du fichier.
- `questions_langues`: une question en allemand (`de`), une en anglais (`en`), une en italien (`it`), dans le même
  esprit, écrites directement dans la langue (pas une traduction mot à mot d'une question française).
- `utiliser_quand`: une phrase en français qui dit la situation couverte, avec les mots ordinaires et les mots du
  métier côte à côte.
- `eviter_si`: zéro à trois entrées `{"si": "<situation proche que cette fiche ne couvre pas>", "voir": "<identifiant
  d'une fiche du fichier, ou null>"}`. Seulement pour une vraie fiche voisine du fichier, ou une limite que la
  fiche dit elle-même. N'invente pas d'identifiant.

Tu n'ajoutes aucun fait: tout ce que tu écris se déduit de la fiche. Si une fiche est trop pauvre pour savoir ce
qu'elle couvre, écris ce que ses étapes permettent de comprendre et ajoute `"pauvre": true`.

## Ta sortie

Le fichier `reperes.json` dans ce dossier: un tableau JSON, un objet par fiche, dans l'ordre du fichier:

```json
[{"id": "<identifiant exact de la fiche>", "questions": ["…", "…", "…", "…"],
  "questions_langues": {"de": "…", "en": "…", "it": "…"},
  "utiliser_quand": "…", "eviter_si": [{"si": "…", "voir": "<id ou null>"}]}]
```

Ton message final se limite à: «N fiches écrites».
