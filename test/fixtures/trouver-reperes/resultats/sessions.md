# Sessions qui n'ont que le dossier et son texte d'entrée (13 novembre 2026)

Ce que les autres passes du banc ne faisaient pas: une session lit le fichier d'entrée généré du dossier, suit ce qu'il
dit, et lance elle-même les commandes de BASE. Dossier: les racines `groupe` et `banque` du terrain réunies en un seul
dossier BASE de 420 fiches. Demandes: les 95 à route attendue et les 15 hors périmètre du banc. Modèle: Opus 5.5.
Intervalles de Clopper-Pearson à 95 %. Verdicts: la règle de BASE (`verdictDe`).

| Passe | Routes justes | Fausses | Une destination de trop | Questions à tort | Abstentions à tort | Hors périmètre justes |
|---|---|---|---|---|---|---|
| Référence du banc: carte à deux étages lue dans des lots préparés (carte des six racines) | 89 sur 95 (93,7 % [86,8 à 97,6]) | 1 | 3 | 1 | 1 | 15 sur 15 |
| Référence du banc: requête écrite par une session, dix candidats du classement du banc lus par une autre | 86 sur 95 (90,5 % [82,8 à 95,6]) | 2 | 4 | 1 | 2 | 13 sur 15 |
| `h`: texte d'entrée «la requête d'abord», toutes les demandes | 84 sur 95 (88,4 % [80,2 à 94,1]) | 0 (0,0 % [0,0 à 3,8]) | 6 | 3 | 2 | 15 sur 15 |
| `h`, les 15 sessions d'une seule demande | 10 sur 13 (76,9 % [46,2 à 95,0]) | 0 | 2 | 0 | 1 | 2 sur 2 |
| `h`, les 8 sessions de 11 ou 12 demandes | 74 sur 82 (90,2 % [81,7 à 95,7]) | 0 | 4 | 3 | 1 | 13 sur 13 |
| `i`: texte d'entrée «la carte d'abord» (celui qui est livré), les mêmes 8 lots | 71 sur 82 (86,6 % [77,3 à 93,1]) | 3 (3,7 % [0,8 à 10,3]) | 4 | 3 | 1 | 12 sur 13 |

Cas discordants sur les mêmes demandes. `h` contre la carte lue en lots préparés, 95 routes: 1 juste pour `h` seule,
6 pour la carte seule (p = 0,13). `h` contre `i`, 82 routes: 6 justes pour `h` seule, 3 pour `i` seule (p = 0,51).
Aucun de ces écarts n'est établi.

Par langue de la demande, passe `h`: 50 justes sur 51 en français, 34 sur 44 dans les autres langues.

Ce que les sessions ont lu et coûté:

| Passe | Requêtes cherchées par demande | Texte lu par demande, hors fichier d'entrée | Jetons de session |
|---|---|---|---|
| `h` | 1,92 (60 demandes sur 110 en ont cherché plus d'une) | environ 3 200 jetons (la sortie des recherches) | 52 859 par session d'une demande; 98 497 par session de 12 demandes |
| `i` | 0,66 (50 demandes sur 95 ont aussi cherché) | environ 5 000 jetons (index lus et recherches; majorant) | 100 351 par session de 12 demandes |

Coût total: 31 sessions, 2 383 674 jetons (`h`: 23 sessions, 1 580 863; `i`: 8 sessions, 802 811).

## Limites

- Une seule passe par texte d'entrée. La variabilité d'une session à l'autre n'est pas mesurée.
- La passe `i` n'a pas de session d'une seule demande. Dans un lot, les demandes se suivent dans une même session: la
  consigne demande de ne rien reporter de l'une à l'autre, rien ne le garantit.
- Les sessions sont des sous-agents d'un harnais de développement. Elles reçoivent, avant la consigne, les instructions
  propres à ce harnais et au poste de travail, que le banc ne maîtrise pas. Le texte d'entrée du dossier n'est donc pas
  le seul texte lu.
- Les requêtes et les fichiers lus sont ceux que la session rapporte. Aucun journal ne les vérifie.
- Le texte lu est compté en caractères divisés par quatre.
- 420 fiches, deux racines. Les 1 260 fiches des six racines n'ont pas été jouées en sessions.
- Les demandes sont des imitations écrites par un modèle, et les fiches aussi.
- Le texte «la requête d'abord» (`h/ENTREE.md`) n'est pas celui qui est livré. Le texte livré est celui de `i/ENTREE.md`.

## Rejouer

```
B=tests/fixtures/trouver-reperes/outils
node $B/noter-sessions.mjs $B/../resultats/passes/h-sessions-requete-opus-5-5
node $B/noter-sessions.mjs $B/../resultats/passes/i-sessions-carte-opus-5-5
```

Avec un autre modèle: `preparer-sessions.mjs <passe> --dossier <dossier BASE des deux racines>`, une session par ligne de
`lancement.tsv`, puis `noter-sessions.mjs <passe> --dossier <dossier>`.
