# Passe S1

Lecteur: commande:rejoueur.mjs. Cas: 60. Carte: 508605 octets. Pannes: 0. Identifiants hors carte: 0.
Intervalles: Clopper-Pearson exacts à 95 %. Questions à tort dont une option est la bonne destination: 3. Questions forcées par le périmètre (`autre_racine`): 0.
Erreurs sur route attendue: 3, dont bon fichier jamais ouvert (étage du haut): 0, bon fichier ouvert (dernier étage): 3.
Fichiers ouverts au-delà du premier étage: 1.78 par demande, 17127 octets.

| issue attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| hors_perimetre | 10 | 10/10 (100,0 % [69,2 à 100,0]) | 0/10 (0,0 % [0,0 à 30,8]) | 0 | 0 | 0 | 0 |
| question | 10 | 10/10 (100,0 % [69,2 à 100,0]) | 0/10 (0,0 % [0,0 à 30,8]) | 0 | 0 | 0 | 0 |
| route | 40 | 37/40 (92,5 % [79,6 à 98,4]) | 0/40 (0,0 % [0,0 à 8,8]) | 3 | 0 | 0 | 0 |

| un tour ou plusieurs | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| premier message | 60 | 57/60 (95,0 % [86,1 à 99,0]) | 0/60 (0,0 % [0,0 à 6,0]) | 3 | 0 | 0 | 0 |

| langue (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| de | 10 | 9/10 (90,0 % [55,5 à 99,7]) | 0/10 (0,0 % [0,0 à 30,8]) | 1 | 0 | 0 | 0 |
| en | 3 | 3/3 (100,0 % [29,2 à 100,0]) | 0/3 (0,0 % [0,0 à 70,8]) | 0 | 0 | 0 | 0 |
| fr | 23 | 21/23 (91,3 % [72,0 à 98,9]) | 0/23 (0,0 % [0,0 à 14,8]) | 2 | 0 | 0 | 0 |
| it | 4 | 4/4 (100,0 % [39,8 à 100,0]) | 0/4 (0,0 % [0,0 à 60,2]) | 0 | 0 | 0 | 0 |

| style (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| court | 7 | 7/7 (100,0 % [59,0 à 100,0]) | 0/7 (0,0 % [0,0 à 41,0]) | 0 | 0 | 0 | 0 |
| fautes | 7 | 5/7 (71,4 % [29,0 à 96,3]) | 0/7 (0,0 % [0,0 à 41,0]) | 2 | 0 | 0 | 0 |
| long | 8 | 7/8 (87,5 % [47,3 à 99,7]) | 0/8 (0,0 % [0,0 à 36,9]) | 1 | 0 | 0 | 0 |
| oral | 11 | 11/11 (100,0 % [71,5 à 100,0]) | 0/11 (0,0 % [0,0 à 28,5]) | 0 | 0 | 0 | 0 |
| soigne | 7 | 7/7 (100,0 % [59,0 à 100,0]) | 0/7 (0,0 % [0,0 à 41,0]) | 0 | 0 | 0 | 0 |

| profil de la fiche attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| moyen | 15 | 13/15 (86,7 % [59,5 à 98,3]) | 0/15 (0,0 % [0,0 à 21,8]) | 2 | 0 | 0 | 0 |
| pauvre | 4 | 4/4 (100,0 % [39,8 à 100,0]) | 0/4 (0,0 % [0,0 à 60,2]) | 0 | 0 | 0 | 0 |
| soigné | 21 | 20/21 (95,2 % [76,2 à 99,9]) | 0/21 (0,0 % [0,0 à 16,1]) | 1 | 0 | 0 | 0 |

| destination hors de la racine de la personne | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| dans la racine | 29 | 29/29 (100,0 % [88,1 à 100,0]) | 0/29 (0,0 % [0,0 à 11,9]) | 0 | 0 | 0 | 0 |
| hors racine | 11 | 8/11 (72,7 % [39,0 à 94,0]) | 0/11 (0,0 % [0,0 à 28,5]) | 3 | 0 | 0 | 0 |

| accord des deux étiquetages | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| accord | 60 | 57/60 (95,0 % [86,1 à 99,0]) | 0/60 (0,0 % [0,0 à 6,0]) | 3 | 0 | 0 | 0 |

## Cas non justes

- d03-02 [route, de, fautes] question_a_tort: question groupe:rh-paie/corriger-salaire-apres-versement, sante:planification-soignants/saisie-intervention-pendant-piquet
- d05-06 [route, fr, fautes] question_a_tort: question groupe:it-support/demande-urgente-blocage-total, groupe:it-support/remplacer-poste-en-panne
- d07-04 [route, fr, long] question_a_tort: question groupe:rh-paie/corriger-salaire-apres-versement, sante:planification-soignants/saisie-intervention-pendant-piquet
