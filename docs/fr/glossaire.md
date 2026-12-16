---
track: start
audience: "tout public"
role: reference
next: "docs/fr/demarrage-rapide.md, docs/fr/vue-d-ensemble.md"
---
# Glossaire (BASE 2.0)

*English version: [docs/glossary.md](../glossary.md)*

BASE 2.0 remplace les empilements improvisés d'«agents» et de «prompts» par un vocabulaire minimal et orthogonal ancré dans l'arborescence d'un dossier texte.

## Objets fondamentaux d'un dossier

| Terme | Sens courant | Emplacement | Tenu par |
| --- | --- | --- | --- |
| **Partie** (`Part`) | Un domaine de travail (racine d'entreprise, département ou équipe). Les parties s'imbriquent. | Tout dossier contenant un fichier `AGENTS.md` (sa **présentation de la partie**). | Le dossier lui-même (sans contour dans Studio) |
| **Façon de travailler** (`Way of working`) | Comment une tâche récurrente est accomplie, étape par étape. | Un titre sous `## Ways of working` dans `AGENTS.md`, ou un dossier `<slug>/SKILL.md`. | Lu par le modèle IA (contour en tirets dans Studio) |
| **Suivie seulement** (`followed only`) | Une façon de travailler qui est une étape d'autres tâches et pas une tâche à elle seule: d'autres façons de travailler l'incluent par une ligne `Follows:`, et elle n'est jamais proposée pour une tâche. | La ligne `Use when: (followed only)` sous son titre, dans une présentation de la partie ou dans un `SKILL.md`. | Lu par le modèle IA (contour en tirets dans Studio) |
| **Règle** (`Rule`) | Une condition permanente et ce qui vaut quand elle est remplie. Livrée automatiquement aux tâches de sa portée, sauf remplacement. | Un titre sous `## Rules` dans `AGENTS.md`. | Livraison calculée par logiciel; prose suivie par le modèle (contour en tirets dans Studio) |
| **Information** | Matériel de référence: politiques, grilles tarifaires, notes, données clients. Contenu à rapporter, jamais ordre à exécuter. | Tout autre fichier, Markdown ou non. Une page `INDEX.md` générée appartient aux vues et reste distincte des informations. | Contenu brut (sans contour dans Studio) |
| **Tableau vérifié** (`Table`) | Tableau de décision dont l'absence de chevauchement et la couverture complète sont prouvées mécaniquement (`Table:`, `Ranges:`, `Decides:`). | Un passage (un titre et ses lignes) d'un fichier d'information `.md`. | Calculé par logiciel (contour continu dans Studio) |
| **Outil** (`Tool`) | Un script (`Script:`) ou connecteur hôte (`Connector:`) avec entrées typées (`Input:`) et, au besoin, un effet déclaré (`Effect:`). | Une section `## Tool: <nom>` dans un dossier `SKILL.md`. | Vérifié par le programme, qui refuse l'appel sans autorisation quand l'outil déclare un effet (contour continu dans Studio) |
| **Relevé** (`Record`) | Trace datée d'une tâche accomplie, épinglée à l'empreinte exacte des règles et textes qui la gouvernaient (`Record:`). | Un passage d'un fichier d'information `.md`; `base check` émet l'avis de caducité `N401` dès que les textes sous lesquels il a été fait changent. | Fraîcheur vérifiée par logiciel (contour continu dans Studio) |

## Frontières et garanties

- **Mécanisme:** Ce que `dist/base.mjs` calcule ou impose de manière déterministe (structure, complétude des tableaux, livraison des règles, vérification du témoin et refus d'effet non autorisé `R06`).
- **Harnais:** L'outil hôte autour du modèle (Claude Code, Cursor, Codex, client MCP, système d'exploitation, Git). BASE n'exige aucun plugin spécifique au-delà des outils génériques (fichiers, terminal ou MCP).
- **Consigne:** Texte en langage naturel lu par le modèle IA (règles, étapes, noyau). Utile et transparent, jamais un verrou mathématique.
- **Témoin (`v3:...`):** Jeton adressé par contenu sur 256 bits qui lie l'état avant changement, l'état après et les éditions exactes. `base keep <témoin>` n'écrit rien si le dossier ou le changement n'est plus celui qui a été montré (refus `R05`, qui nomme ce qui diffère et n'imprime aucun témoin). Il prouve ce qu'un aperçu a imprimé; il ne prouve pas que quelqu'un l'a lu.
- **Autorisation (`base allow "<capacité> (local)"`):** Une capacité et un niveau qui couvrent les outils dont la ligne `Effect:` nomme cette capacité à ce niveau ou en dessous. `base allow` montre les outils couverts et, sur le oui de la personne, écrit la ligne d'autorisation qui garde chacun avec l'empreinte de son code: un outil ajouté ou modifié ensuite est redemandé. Elle revient à la personne. Sur la ligne de commande, BASE ne peut pas savoir qui l'a tapée (voir [Limites](limites.md#3-la-souveraineté-des-données-dépend-de-votre-fournisseur-de-modèle-et-de-vos-outils)).
- **Livraison:** L'ensemble exact des règles qui atteignent une façon de travailler, compte tenu de l'imbrication, de `Applies to:`, de `May be replaced.`/`Replaces:` et de `Adopts:`.

## Autres mots de la documentation et de Studio

| Terme | Sens |
| --- | --- |
| **Présentation de la partie** (`face`) | Le `AGENTS.md` d'une partie: son titre, sa description, ses règles et ses façons de travailler. |
| **Passage** | Un titre d'un fichier d'information avec ses lignes, jusqu'au titre suivant de même niveau ou de niveau supérieur. |
| **Adresse** | Le nom d'une chose, tel que `find` l'imprime: un chemin relatif avec au plus un `#` (`reception/group-booking`, `vat.md#swiss-vat-rates`), ou une ligne de tableau (`vat.md#swiss-vat-rates[standard]`). |
| **Exemple** | Une ligne de `examples.md` (une demande et les façons de travailler qui doivent y répondre), ou une ligne du tableau d'un outil (des entrées et ce que l'outil donne, `gives`). |
| **Remplacée** | Une règle dont une autre règle, écrite avec `Replaces:`, prend la place pour une façon de travailler. Seule une règle marquée `May be replaced.` peut être remplacée. |
| **Adoptée** (Studio: *Livrées d'à côté*) | Une règle qu'une partie reçoit par une ligne `Adopts:` de sa tête, depuis une partie qui n'est pas au-dessus d'elle. |
| **Paquet** | Une partie avec sa propre ligne `BASE:`, montée par une partie hôte avec une ligne `Mounts:` épinglée à une empreinte. Un paquet apporté par une édition `fetch`, montrée par `base change` et écrite par `base keep`, garde son origine dans `packages.md`. |
| **Constat** | Ce que `check` signale: une erreur (`E...`, le dossier doit être réparé; Studio: *À réparer*) ou un avis (`N...`, le dossier reste valide). |
| **Refus** | Un appel que le programme n'exécute pas (`R01` à `R09`), avec une ligne qui commence par `refused:` et dit pourquoi, quel que soit le code de sortie. |
| **Page d'index** (vue) | Un `INDEX.md` généré qui liste ce que contient une partie, écrit par le programme quand la racine déclare `Views: pages-3.`; jamais modifié à la main. |
| **Noyau** | Le texte fixe dans la langue du dossier (français, anglais, allemand ou italien) qui dit à un assistant comment travailler dans le dossier: `start` en écrit un comme description du `AGENTS.md` racine, et `base serve` envoie le sien aux clients MCP. |
| **Empreinte** | L'empreinte du contenu exact du dossier (`tree hash`) ou d'un texte; elle change dès qu'un octet change. |
| **Échéance** | Une ligne `Due:`; `base check --on <date>` liste ce qui est dû au plus tard à cette date (Studio: *Travaux ouverts*). |
| **Module de recherche** | Une commande facultative, donnée par `--finding` ou par la configuration, qui répond aux demandes de `examples.md`; `contrib/` en fournit deux. |
| **Magasin d'exécutions** (Studio: *Exécutions*) | Le dossier qu'écrit le banc d'évaluation (`scripts/bench`), hors du dossier BASE, et que `serve --runs` affiche. |
| **Portes A, B, C** | Les trois entrées d'un même dossier: des fichiers simples lus par tout assistant qui ouvre un dossier (A), le programme `base` en ligne de commande ou comme serveur MCP (B), et BASE Studio dans un navigateur local (C). |
| **BASE Studio** | L'atelier local qu'ouvre `base serve --http <port>` sur `127.0.0.1`; `serve --export <fichier>` en écrit un instantané en lecture seule (une *vue exportée*). |
| **Édition (du standard)** | Une version publiée du format, nommée par deux nombres (`2.0`); `base version` l'imprime sur sa ligne `issue:`, et le mot `issue` de cette ligne désigne l'édition. Aucun rapport avec un ticket du suivi du projet. |

## Jetons anglais fixes du format

Les titres de structure (`## Rules`, `## Ways of working`, `## Tool:`) et les jetons de champ (`BASE:`, `Use when:`, `Table:`, `Ranges:`, `Decides:`, `Applies to:`, `May be replaced.`, `Replaces:`, `Adopts:`, `Mounts:`, `Ignore:`, `Effect:`, `Input:`, `Script:`, `Connector:`, `Due:`, `Record:`, `Names:`, `Meta:`) se lisent en anglais, en français, en allemand et en italien (`## Règles`, `Quand:`, `Décide:`; `suite/words.tsv` donne chaque forme), et chaque forme donne les mêmes faits: un dossier BASE 2.0 reste ainsi portable d'un outil à l'autre. `BASE:` n'a qu'une forme, comme les mots d'une valeur à grammaire fermée (les parenthèses de `Effect:`, les types de `Input:`). Six jetons des cellules et des lignes n'ont eux aussi qu'une forme:

| Jeton | Où | Sens |
| --- | --- | --- |
| `*` | cellule clé d'un tableau vérifié | n'importe quelle valeur |
| `else` | cellule clé d'un tableau vérifié | toute valeur qu'aucune autre ligne de la colonne ne cite: la ligne qui répond pour une valeur que le tableau ne nomme pas |
| `a..b`, `a..`, `..b` | cellule d'une colonne nommée par `Ranges:` | chaque nombre (à l'échelle décimale et dans l'unité de la colonne) ou date de `a` à `b`, bornes comprises; `..b` n'a pas de borne basse et `a..` pas de borne haute |
| `gives` | en-tête du tableau d'exemples d'un outil | la colonne du résultat attendu |
| `=>` | ligne de `examples.md` | entre une demande et les adresses qui doivent y répondre |
| `none` | ligne de `examples.md` | la demande ne doit rien trouver |

La décimale la plus fine écrite dans une colonne de plages en fixe le pas (le format appelle le nombre de décimales l'échelle de la colonne): avec `..2.5` et `2.6..`, la colonne tient des valeurs à une décimale, et une valeur écrite avec plus de décimales (`2.55`) ne trouve aucune ligne. `check` ne voit aucun trou entre `2.5` et `2.6`, car aucune valeur de la colonne ne tombe entre les deux. Écrivez les bornes avec la précision des valeurs que vous chercherez.

Une marque comme `[À VALIDER]` n'est pas un jeton du format: elle appartient à l'équipe et s'écrit dans sa langue. Pour qu'un tableau reste lisible par la personne qui en porte la règle, une phrase dans ses mots peut dire comment lire `else` et les plages, sans recopier aucun chiffre: un chiffre recopié ne suit pas la modification suivante. Toute la prose, les titres d'objets, les descriptions et les valeurs des cellules s'écrivent librement en français ou dans toute autre langue, en texte UTF-8.

## Mots de la version 1.5.3

Le convertisseur `dist/base-from-1.mjs` reprend un dossier 1.5.3 dans ces mots ([specs/program.md](../../specs/program.md), section 9.2):

| En 1.5.3 | En 2.0 |
| --- | --- |
| agent (`.ai/agents/<a>/AGENT.md`) | partie (`<a>/AGENTS.md`); les consignes de l'agent deviennent une information (`<a>/about.md`), à trier avec la personne |
| process | façon de travailler (`<a>/<n>/SKILL.md`) |
| compétence | façon de travailler suivie seulement (un `SKILL.md` avec la ligne `Use when: (followed only)`) |
| fiche d'outil | outil (`## Tool:` dans le `SKILL.md` qui l'utilise); le texte de la fiche reste une information |
| document avec en-tête | information (son en-tête réduit aux clés propres à la personne) |
| test de routage | exemple de recherche (une ligne de `examples.md`) |

Le titre de la nouvelle racine est le nom du dossier lu, ou celui donné avec `base-from-1 <dossier> --title <titre>`. Un extrait de code qui nomme un fichier repris devient un lien, et une façon de travailler livre ce qu'elle lie. Le rapport liste chacun de ces liens avec son fichier, sa ligne et sa destination: lisez-les avant de dire oui, car une phrase peut nommer un chemin et parler d'un autre fichier. Pour garder l'un d'eux comme texte, reformulez-le dans l'ancien dossier et convertissez de nouveau.

Un dossier qui vient d'être converti n'a pas d'état convenu tant que vous ne l'avez pas gardé: d'ici là, `base at` lit le disque et le dit. `base change` montre le premier accord, et `base keep` avec son témoin le garde.
