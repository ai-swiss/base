# Passe -

Lecteur: sans-modele. Cas: 76. Carte: 508605 octets. Pannes: 0. Identifiants hors carte: 0.
Intervalles: Clopper-Pearson exacts à 95 %. Questions à tort dont une option est la bonne destination: 0. Questions forcées par le périmètre (`autre_racine`): 0.
Erreurs sur route attendue: 0, dont bon fichier jamais ouvert (étage du haut): 0, bon fichier ouvert (dernier étage): 0.
Fichiers ouverts au-delà du premier étage: 0.00 par demande.

| issue attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| changer | 31 | 2/31 (6,5 % [0,8 à 21,4]) | 11/31 (35,5 % [19,2 à 54,6]) | 16 | 2 | 0 | 0 |
| continuer | 30 | 0/30 (0,0 % [0,0 à 11,6]) | 13/30 (43,3 % [25,5 à 62,6]) | 12 | 5 | 0 | 0 |
| hors_perimetre | 15 | 3/15 (20,0 % [4,3 à 48,1]) | 4/15 (26,7 % [7,8 à 55,1]) | 8 | 0 | 0 | 0 |

| un tour ou plusieurs | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| plusieurs tours | 76 | 5/76 (6,6 % [2,2 à 14,7]) | 28/76 (36,8 % [26,1 à 48,7]) | 36 | 7 | 0 | 0 |

| langue (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| de | 6 | 1/6 (16,7 % [0,4 à 64,1]) | 3/6 (50,0 % [11,8 à 88,2]) | 1 | 1 | 0 | 0 |
| en | 3 | 0/3 (0,0 % [0,0 à 70,8]) | 0/3 (0,0 % [0,0 à 70,8]) | 3 | 0 | 0 | 0 |
| fr | 17 | 1/17 (5,9 % [0,1 à 28,7]) | 8/17 (47,1 % [23,0 à 72,2]) | 7 | 1 | 0 | 0 |
| it | 5 | 0/5 (0,0 % [0,0 à 52,2]) | 0/5 (0,0 % [0,0 à 52,2]) | 5 | 0 | 0 | 0 |

| style (route attendue) | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| fautes | 6 | 1/6 (16,7 % [0,4 à 64,1]) | 2/6 (33,3 % [4,3 à 77,7]) | 2 | 1 | 0 | 0 |
| long | 11 | 0/11 (0,0 % [0,0 à 28,5]) | 4/11 (36,4 % [10,9 à 69,2]) | 6 | 1 | 0 | 0 |
| oral | 8 | 1/8 (12,5 % [0,3 à 52,7]) | 4/8 (50,0 % [15,7 à 84,3]) | 3 | 0 | 0 | 0 |
| soigne | 6 | 0/6 (0,0 % [0,0 à 45,9]) | 1/6 (16,7 % [0,4 à 64,1]) | 5 | 0 | 0 | 0 |

| profil de la fiche attendue | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| moyen | 12 | 2/12 (16,7 % [2,1 à 48,4]) | 4/12 (33,3 % [9,9 à 65,1]) | 6 | 0 | 0 | 0 |
| pauvre | 4 | 0/4 (0,0 % [0,0 à 60,2]) | 1/4 (25,0 % [0,6 à 80,6]) | 2 | 1 | 0 | 0 |
| soigné | 15 | 0/15 (0,0 % [0,0 à 21,8]) | 6/15 (40,0 % [16,3 à 67,7]) | 8 | 1 | 0 | 0 |

| destination hors de la racine de la personne | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| dans la racine | 30 | 2/30 (6,7 % [0,8 à 22,1]) | 11/30 (36,7 % [19,9 à 56,1]) | 15 | 2 | 0 | 0 |
| hors racine | 1 | 0/1 (0,0 % [0,0 à 97,5]) | 0/1 (0,0 % [0,0 à 97,5]) | 1 | 0 | 0 | 0 |

| accord des deux étiquetages | n | justes | routes fausses | questions à tort | abstentions à tort | partiels | sans réponse |
|---|---|---|---|---|---|---|---|
| accord | 74 | 5/74 (6,8 % [2,2 à 15,1]) | 26/74 (35,1 % [24,4 à 47,1]) | 36 | 7 | 0 | 0 |
| arbitré | 2 | 0/2 (0,0 % [0,0 à 84,2]) | 2/2 (100,0 % [15,8 à 100,0]) | 0 | 0 | 0 | 0 |

## Cas non justes

- d01-07 [continuer, fr, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d01-08 [changer, de, oral] faux: changer sante:bloc-operatoire/programme-operatoire-de-la-semaine
- d01-09 [hors_perimetre, en, soigne] faux: changer sante:dossiers-medicaux/rectification-note-medicale
- d01-19 [changer, it, long] question_a_tort: question 
- d01-26 [continuer, en, oral] faux (sorti du mode d'emploi actif à tort): changer energie:clients-entreprises/changement-titulaire-fusion-entreprise
- d01-31 [changer, fr, oral] faux: changer groupe:rh-paie/traiter-conge-autre-parent
- d01-32 [hors_perimetre, fr, fautes] question_a_tort: question 
- d01-42 [changer, fr, fautes] faux: changer sante:facturation-patients/rappel-facture-impayee
- d01-44 [continuer, fr, long] question_a_tort: question 
- d02-35 [continuer, fr, court] faux (sorti du mode d'emploi actif à tort): changer groupe:it-securite-projets/restauration-unitaire-fichier-dossier
- d02-36 [continuer, de, fautes] abstention_a_tort: abstention  (hors_perimetre)
- d02-37 [continuer, fr, long] faux (sorti du mode d'emploi actif à tort): changer assurance:souscription-particuliers/etablir-offre-maladie-complementaire
- d02-38 [continuer, en, soigne] faux (sorti du mode d'emploi actif à tort): changer sante:qualite/visite-renouvellement-accreditation
- d02-39 [changer, fr, soigne] faux: changer banque:comptes/cloturer-compte-demande-titulaire
- d02-41 [changer, de, oral] faux: changer energie:recouvrement-coupures/passage-en-perte-creance-irrecouvrable
- d02-42 [changer, it, long] question_a_tort: question 
- d02-44 [hors_perimetre, fr, fautes] question_a_tort: question 
- d03-35 [continuer, fr, fautes] faux (sorti du mode d'emploi actif à tort): changer energie:facturation-energie/corriger-facture-releve-errone
- d03-36 [continuer, de, long] question_a_tort: question 
- d03-37 [continuer, it, oral] question_a_tort: question 
- d03-38 [continuer, fr, soigne] question_a_tort: question 
- d03-40 [changer, fr, long] question_a_tort: question 
- d03-41 [changer, en, oral] question_a_tort: question 
- d03-42 [changer, fr, fautes] question_a_tort: question 
- d03-44 [hors_perimetre, de, long] faux: changer banque:paiements/rappel-paiement-fraude-urgent
- d04-04 [changer, en, soigne] question_a_tort: question 
- d04-07 [continuer, it, fautes] abstention_a_tort: abstention  (hors_perimetre)
- d04-11 [hors_perimetre, de, oral] question_a_tort: question 
- d04-14 [changer, fr, long] faux: changer energie:raccordements/relance-dossier-raccordement-incomplet
- d04-21 [changer, fr, fautes] question_a_tort: question 
- d04-24 [continuer, fr, court] question_a_tort: question 
- d04-28 [hors_perimetre, fr, soigne] faux: changer assurance:prestations-accident/instruire-rente-invalidite-accident
- d04-31 [hors_perimetre, fr, oral] faux: changer banque:hypotheques/demande-hypotheque-logement-propre
- d04-38 [changer, fr, long] faux: changer sante:bloc-operatoire/intercaler-urgence-programme-du-jour
- d04-41 [continuer, de, soigne] question_a_tort: question 
- d05-35 [continuer, fr, fautes] faux (sorti du mode d'emploi actif à tort): changer banque:hypotheques/payer-facture-credit-construction
- d05-36 [continuer, fr, court] faux (sorti du mode d'emploi actif à tort): changer groupe:services-generaux/badge-desactivation-depart
- d05-37 [continuer, de, oral] faux (sorti du mode d'emploi actif à tort): changer groupe:conformite-risques/incident-operationnel-declaration-perte
- d05-38 [continuer, en, soigne] abstention_a_tort: abstention  (hors_perimetre)
- d05-39 [changer, it, long] question_a_tort: question 
- d05-40 [changer, fr, soigne] question_a_tort: question 
- d05-42 [changer, fr, long] faux: changer banque:conformite-bancaire/bloquer-avoirs-apres-communication
- d05-43 [hors_perimetre, en, oral] question_a_tort: question 
- d05-44 [hors_perimetre, fr, fautes] question_a_tort: question 
- d06-35 [continuer, fr, oral] faux (sorti du mode d'emploi actif à tort): changer banque:paiements/fichier-paiements-entreprise-rejete
- d06-36 [continuer, de, soigne] question_a_tort: question 
- d06-38 [continuer, fr, long] abstention_a_tort: abstention  (hors_perimetre)
- d06-39 [changer, fr, soigne] question_a_tort: question 
- d06-40 [changer, it, oral] question_a_tort: question 
- d06-41 [changer, de, fautes] abstention_a_tort: abstention  (hors_perimetre)
- d06-42 [changer, fr, long] question_a_tort: question 
- d06-44 [hors_perimetre, en, long] question_a_tort: question 
- d07-35 [continuer, fr, oral] question_a_tort: question 
- d07-36 [continuer, de, long] question_a_tort: question 
- d07-37 [continuer, en, fautes] faux (sorti du mode d'emploi actif à tort): changer sante:hotellerie-logistique/reclamation-sur-repas
- d07-38 [continuer, fr, soigne] question_a_tort: question 
- d07-39 [changer, fr, oral] question_a_tort: question 
- d07-40 [changer, fr, long] abstention_a_tort: abstention  (hors_perimetre)
- d07-41 [changer, it, soigne] question_a_tort: question 
- d07-42 [changer, fr, fautes] faux: changer energie:chantiers/etablir-plan-signalisation-chantier
- d07-43 [hors_perimetre, de, oral] question_a_tort: question 
- d07-44 [continuer, fr, long] faux (sorti du mode d'emploi actif à tort): changer assurance:prestations-maladie/examiner-devis-dentaire-prealable
- d08-06 [continuer, fr, fautes] question_a_tort: question 
- d08-14 [changer, en, long] question_a_tort: question 
- d08-16 [continuer, fr, long] faux (sorti du mode d'emploi actif à tort): changer assurance:courtiers/conflit-deux-mandats-meme-client
- d08-22 [changer, fr, oral] faux: changer immo:etats-des-lieux/defauts-decouverts-apres-sortie
- d08-23 [hors_perimetre, it, fautes] question_a_tort: question 
- d08-29 [continuer, fr, court] question_a_tort: question 
- d08-30 [changer, de, long] faux: changer groupe:achats/negocier-hausse-prix-fournisseur
- d08-36 [continuer, en, long] faux (sorti du mode d'emploi actif à tort): changer assurance:souscription-entreprises/decompte-participation-aux-excedents
- d08-43 [changer, de, soigne] question_a_tort: question 
