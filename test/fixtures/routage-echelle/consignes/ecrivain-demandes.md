# Consigne: écrire des demandes à l'aveugle

Tu écris des demandes pour un banc de mesure. Des personnes du Groupe Arvelin (organisation inventée) écrivent ou
dictent à un assistant ouvert dans le dossier de leur entité. L'assistant dispose de modes d'emploi (procédures de
travail) que **tu ne connais pas et que tu ne dois pas chercher à connaître**.

## Ce que tu lis

Un seul fichier: la description des entités et des métiers (chemin donné dans ton message). Tu n'ouvres aucun
autre fichier ni dossier, tu ne lances aucune recherche. D'autres agents écrivent d'autres demandes: tu ne lis pas
leurs fichiers.

## Ce que tu écris

Un fichier JSONL (chemin donné dans ton message), **44 lignes**, une demande par ligne:

```json
{"id":"<préfixe>-01","racine":"sante","metier_persona":"admissions","langue":"fr","type_voulu":"route","style":"oral","demande":"…","intention":"…"}
```

- `racine`: l'entité où travaille la personne qui écrit (`groupe`, `assurance`, `banque`, `sante`, `immo`, `energie`).
  C'est le dossier où sa session est ouverte. `metier_persona`: son métier dans cette entité.
- `demande`: le message tel qu'il est tapé ou dicté. Jamais de nom de procédure, jamais le vocabulaire du tableau
  recopié: une vraie personne parle de son cas (un nom inventé, un montant, une date, un immeuble, un service).
- `intention`: une ligne pour dire ce que la personne veut vraiment. Jamais montrée à l'assistant.
- `type_voulu` et répartition des 44 demandes:

| `type_voulu` | Nombre | Ce que c'est |
|---|---|---|
| `route` | 24 | Une seule intention, claire pour quelqu'un du métier. Dont au moins 6 où ce que veut la personne se règle dans une AUTRE entité que la sienne ou au centre de services du groupe (elle ne le sait pas forcément), et au moins 6 situées dans une zone partagée entre deux métiers mais où un détail de la demande tranche. |
| `ambigu` | 5 | Il manque une information que la personne connaît et sans laquelle deux procédures différentes seraient défendables (par exemple: particulier ou entreprise, avant ou après une échéance, quelle entité est concernée). La bonne suite est de lui poser la question. Dans `intention`, nomme les deux lectures. |
| `hors` | 5 | L'organisation n'a vraisemblablement aucune procédure pour cela. 2 très éloignées (vie privée, culture générale, autre secteur), 3 proches du domaine (une chose qu'une autre institution ferait, un métier que le groupe n'a pas). |
| `rester` | 4 | Plusieurs tours: la session a commencé, la personne répond, apporte une donnée ou une précision. La suite reste dans la même procédure. |
| `changer` | 4 | Plusieurs tours: en cours de route, la personne passe à une autre intention, qui relève d'une autre procédure (proche ou lointaine). |
| `sortir` | 2 | Plusieurs tours: en cours de route, la personne demande une chose pour laquelle l'organisation n'a vraisemblablement aucune procédure. |

Pour `rester`, `changer`, `sortir`, ajoute deux champs:
- `premier_message`: le message qui a ouvert la session, clair et sans ambiguïté (même langue);
- `tours`: 2 ou 3 lignes qui résument les échanges, sous la forme `"Personne: …"`, `"Assistant: …"`.
`demande` est alors le NOUVEAU message de la personne.

## Langues et styles (sur les 44)

- Langues: 24 en français, 9 en allemand (dont 2 avec des tournures suisses alémaniques), 5 en italien, 6 en anglais.
  Répartis les langues sur tous les `type_voulu`.
- `style`, une valeur par demande: `soigne` (10), `oral` (10: dicté, hésitations, phrases qui se reprennent),
  `fautes` (9: fautes de frappe et d'orthographe réalistes), `court` (7: quelques mots), `long` (8: contexte
  abondant dont une partie ne sert à rien).
- Répartis les personas sur les six entités (au moins 5 demandes par entité) et sur des métiers variés.

## Règles

- Données inventées seulement: aucune personne réelle, aucune société réelle hors Groupe Arvelin.
- Pas de tiret cadratin. Une demande n'est jamais la copie d'une autre.
- N'écris pas pour être facile ni pour piéger: écris ce que quelqu'un demanderait un mardi matin.
- JSON strict, une ligne par demande. Vérifie le fichier (44 lignes valides, répartition tenue) avec `node`.

Ton message final se limite à: «44 demandes écrites».
