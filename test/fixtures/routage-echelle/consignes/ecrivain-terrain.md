# Consigne: écrire les modes d'emploi de quelques métiers

Tu écris une partie du terrain d'un banc de mesure. Tu ne vois pas les demandes qui seront posées, et tu ne les
verras jamais. D'autres agents écrivent d'autres métiers en même temps: tu ne lis pas leurs fichiers.

## Ce que tu lis

Un seul fichier: la description des entités et des métiers du Groupe Arvelin (chemin donné dans ton message).
Rien d'autre. Tu n'ouvres aucun autre dossier.

## Ce que tu écris

Pour chaque métier de ton lot, un fichier `<identifiant du métier>.json` dans ton dossier de sortie:

```json
{"agent": {"id": "<identifiant du métier>", "title": "…", "description": "…", "use_when": "Quand la demande concerne …", "keywords": ["…"]},
 "fiches": [
  {"id": "kebab-case-ascii", "title": "…", "description": "une phrase", "use_when": "Quand …",
   "keywords": ["…"], "examples": ["…"], "avoid_when": ["…"], "etapes": ["…", "…", "…"]}
 ]}
```

Exactement **21 modes d'emploi par métier**. Un mode d'emploi est une procédure de travail que suit une personne
de l'équipe avec un assistant: un geste précis, avec un début et une fin (pas un thème, pas un service entier).
Données inventées seulement: aucune personne réelle, aucune société réelle, aucun produit réel.

## Ce qui rend le terrain honnête

Un vrai référentiel d'entreprise n'est pas propre. Écris-le comme il existe dans la vie:

- **Voisins proches.** Au moins 8 des 21 modes d'emploi d'un métier ont un voisin qui lui ressemble: même objet et
  autre cas (particulier ou entreprise, avant ou après l'échéance, en dessous ou au-dessus d'un montant, première
  fois ou renouvellement, urgent ou planifié, entrée ou sortie). Deux voisins ne sont jamais des copies: ce qui les
  sépare est un fait que la personne qui demande connaît.
- **Exceptions.** Deux ou trois modes d'emploi par métier portent une exception («sauf pour…», «uniquement si…»)
  qui renvoie le cas vers un autre mode d'emploi, parfois d'un autre métier ou d'une autre entité.
- **Frontières avec les autres métiers.** La description des métiers montre des zones partagées (une facture
  contestée, un dégât d'eau, un changement d'adresse, un impayé, un incident, un accès informatique existent dans
  plusieurs entités). Écris ta part de ces zones avec les mots de TON métier, sans chercher à les distinguer
  artificiellement des autres: ce que font les autres équipes, tu ne le sais que par la description.
- **Homonymes.** Certains titres sont banals et se retrouveraient ailleurs («Traiter une réclamation», «Changement
  d'adresse», «Demande urgente»). Garde-en quelques-uns.

## Qualité inégale, par métier (imposée)

Ton message donne un profil à chaque métier. Respecte-le strictement, c'est une variable de la mesure.

- **soigné**: `use_when` précis (qui, quoi, dans quel cas), 2 ou 3 `examples` en langage naturel, `avoid_when`
  rempli pour tout mode d'emploi qui a un voisin (il nomme le cas voisin en clair), 3 à 5 mots-clés.
- **moyen**: `use_when` correct mais court; `examples` sur la moitié des modes d'emploi seulement; `avoid_when` sur
  un tiers seulement; quelques titres en jargon du métier.
- **pauvre**: écrit vite par quelqu'un de pressé. `use_when` d'une ligne vague («Pour les questions de …»), parfois
  presque identique entre deux voisins; aucun `examples` (liste vide); aucun `avoid_when` (liste vide); titres
  courts, sigles internes inventés non expliqués; 1 ou 2 mots-clés. La procédure reste réelle et distincte, c'est
  sa fiche qui est mal écrite. La fiche du métier lui-même (`agent`) est pauvre aussi.

## Règles de forme

- Français, sans tiret cadratin ni demi-cadratin, formulations épicènes («la personne assurée», «le ou la
  locataire», «client·e»).
- `id`: minuscules ASCII, chiffres et tirets, unique dans le métier, 3 à 6 mots.
- `examples`: phrases qu'une personne de l'équipe dirait à l'assistant. `avoid_when`: phrases courtes.
- `etapes`: 3 à 5 étapes d'une ligne, propres à ce mode d'emploi.
- JSON strict, valide, en UTF-8. Vérifie chaque fichier avec `node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))' <fichier>` et compte 21 fiches.

Ton message final se limite à: «N fichiers écrits», avec le nombre de fiches par fichier.
