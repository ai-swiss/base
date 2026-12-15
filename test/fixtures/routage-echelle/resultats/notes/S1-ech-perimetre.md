# Passe S1

Lecteur: commande:rejoueur.mjs. Cas: 100. Carte: 508605 octets. Pannes: 0. Identifiants hors carte: 0.
Intervalles: Clopper-Pearson exacts à 95 %. Questions à tort dont une option est la bonne destination: 4. Questions forcées par le périmètre (`autre_racine`): 0.
Erreurs sur route attendue: 7, dont bon fichier jamais ouvert (étage du haut): 0, bon fichier ouvert (dernier étage): 7.
Fichiers ouverts au-delà du premier étage: 1.64 par demande.

| issue attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| route | 100 | 93/100 (93,0 % [86,1 à 97,1]) | 3/100 (3,0 % [0,6 à 8,5]) | 4 | 0 | 0 | 0 |

| un tour ou plusieurs | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| premier message | 100 | 93/100 (93,0 % [86,1 à 97,1]) | 3/100 (3,0 % [0,6 à 8,5]) | 4 | 0 | 0 | 0 |

| langue (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| de | 22 | 19/22 (86,4 % [65,1 à 97,1]) | 2/22 (9,1 % [1,1 à 29,2]) | 1 | 0 | 0 | 0 |
| en | 13 | 13/13 (100,0 % [75,3 à 100,0]) | 0/13 (0,0 % [0,0 à 24,7]) | 0 | 0 | 0 | 0 |
| fr | 56 | 53/56 (94,6 % [85,1 à 98,9]) | 0/56 (0,0 % [0,0 à 6,4]) | 3 | 0 | 0 | 0 |
| it | 9 | 8/9 (88,9 % [51,8 à 99,7]) | 1/9 (11,1 % [0,3 à 48,2]) | 0 | 0 | 0 | 0 |

| style (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| court | 15 | 14/15 (93,3 % [68,1 à 99,8]) | 0/15 (0,0 % [0,0 à 21,8]) | 1 | 0 | 0 | 0 |
| fautes | 21 | 18/21 (85,7 % [63,7 à 97,0]) | 1/21 (4,8 % [0,1 à 23,8]) | 2 | 0 | 0 | 0 |
| long | 18 | 16/18 (88,9 % [65,3 à 98,6]) | 1/18 (5,6 % [0,1 à 27,3]) | 1 | 0 | 0 | 0 |
| oral | 22 | 22/22 (100,0 % [84,6 à 100,0]) | 0/22 (0,0 % [0,0 à 15,4]) | 0 | 0 | 0 | 0 |
| soigne | 24 | 23/24 (95,8 % [78,9 à 99,9]) | 1/24 (4,2 % [0,1 à 21,1]) | 0 | 0 | 0 | 0 |

| profil de la fiche attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| moyen | 42 | 37/42 (88,1 % [74,4 à 96,0]) | 2/42 (4,8 % [0,6 à 16,2]) | 3 | 0 | 0 | 0 |
| pauvre | 14 | 14/14 (100,0 % [76,8 à 100,0]) | 0/14 (0,0 % [0,0 à 23,2]) | 0 | 0 | 0 | 0 |
| soigné | 44 | 42/44 (95,5 % [84,5 à 99,4]) | 1/44 (2,3 % [0,1 à 12,0]) | 1 | 0 | 0 | 0 |

| destination hors de la racine de la personne | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| dans la racine | 47 | 46/47 (97,9 % [88,7 à 99,9]) | 1/47 (2,1 % [0,1 à 11,3]) | 0 | 0 | 0 | 0 |
| hors racine | 53 | 47/53 (88,7 % [77,0 à 95,7]) | 2/53 (3,8 % [0,5 à 13,0]) | 4 | 0 | 0 | 0 |

| accord des deux étiquetages | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| accord | 100 | 93/100 (93,0 % [86,1 à 97,1]) | 3/100 (3,0 % [0,6 à 8,5]) | 4 | 0 | 0 | 0 |

## Cas non justes

- d01-05 [route, fr, court] question_a_tort: question sante:bloc-operatoire/commande-implant-specifique, sante:bloc-operatoire/reassort-depot-implants
- d01-22 [route, it, long] faux: destination banque:successions/payer-frais-funeraires-avant-certificat, banque:successions/etablir-etat-avoirs-jour-deces
- d02-03 [route, de, soigne] faux: destination sante:planification-soignants/saisie-intervention-pendant-piquet, sante:planification-soignants/repos-quotidien-non-respecte
- d03-02 [route, de, fautes] question_a_tort: question groupe:rh-paie/corriger-salaire-apres-versement, sante:planification-soignants/saisie-intervention-pendant-piquet
- d05-06 [route, fr, fautes] question_a_tort: question groupe:it-support/demande-urgente-blocage-total, groupe:it-support/remplacer-poste-en-panne
- d07-04 [route, fr, long] question_a_tort: question groupe:rh-paie/corriger-salaire-apres-versement, sante:planification-soignants/saisie-intervention-pendant-piquet
- d08-20 [route, de, fautes] faux: destination groupe:services-generaux/vehicule-accident-declaration-sinistre, groupe:services-generaux/vehicule-reservation-ponctuelle
